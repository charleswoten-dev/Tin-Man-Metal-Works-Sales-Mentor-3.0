import { supabaseAdmin, isAdminConfigured } from './supabaseAdmin.js';

// Per-request entitlement checking.
//
// The registration gate (routes/register.js) only runs once, when the account is
// created. Supabase sessions are long-lived and auto-refresh, so without a
// per-request check a buyer whose subscription churned would keep full access
// until they next signed in — which may be never. This module lets the API
// confirm, on every request, that the caller is still an active, non-revoked
// buyer, so a revocation lands on their very next request.

// Sent to the client when a real, authenticated user is no longer entitled, so
// the UI can tell "your access ended" apart from "your session expired".
export const ACCESS_REVOKED = 'ACCESS_REVOKED';

// Is this email still entitled to use the Mentor?
//
// Entitled = an approved_buyers row that is active AND, if they have any license
// rows at all, at least one that isn't revoked. A buyer with no license row is
// judged on `active` alone: provisioning always writes a license, so a missing
// one is a data anomaly, and locking a paying customer out over it would be a
// worse failure than letting them through on the `active` flag.
export async function isActiveBuyer(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return { ok: false, reason: 'no email' };

  const { data: buyer, error: buyerErr } = await supabaseAdmin
    .from('approved_buyers')
    .select('active, access_expires_at')
    .eq('email', normalized)
    .maybeSingle();
  if (buyerErr) throw buyerErr;
  if (!buyer) return { ok: false, reason: 'not an approved buyer' };
  if (!buyer.active) return { ok: false, reason: 'buyer inactive' };
  // Group pass members have an end date; real buyers have none (NULL).
  if (buyer.access_expires_at && new Date(buyer.access_expires_at).getTime() <= Date.now()) {
    return { ok: false, reason: 'group pass ended', passEnded: true };
  }

  const { data: licenses, error: licErr } = await supabaseAdmin
    .from('licenses')
    .select('revoked')
    .eq('email', normalized);
  if (licErr) throw licErr;
  if (licenses?.length && !licenses.some((l) => !l.revoked)) {
    return { ok: false, reason: 'all licenses revoked' };
  }

  return { ok: true };
}

// Express middleware — gate an API route behind "a signed-in, still-entitled
// buyer". Verifies the caller's Supabase access token, resolves it to an email,
// then checks entitlement.
//
// Fails CLOSED: if the token can't be verified the request is rejected, and if
// the entitlement lookup itself errors we return 503 (a retryable "try again")
// rather than assuming the caller is entitled.
export async function requireActiveBuyer(req, res, next) {
  if (!isAdminConfigured) {
    return res.status(503).json({ error: 'Server not configured.' });
  }

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Please sign in to keep working with the Tin Man.' });
  }

  let email;
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error) {
      // Distinguish "this token is bad" from "we couldn't reach Supabase".
      // supabase-js reports a network/5xx blip as a retryable error rather than
      // throwing, and telling a paying buyer to sign in again during an outage
      // is both wrong and useless — signing in would fail too. Ask them to retry.
      if (error.name === 'AuthRetryableFetchError' || !error.status || error.status >= 500) {
        console.error('[access] auth lookup unavailable:', error.message || error);
        return res.status(503).json({ error: 'Could not verify your access right now. Please try again.' });
      }
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }
    if (!data?.user?.email) {
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }
    email = data.user.email;
  } catch (err) {
    console.error('[access] token verification failed:', err?.message || err);
    return res.status(503).json({ error: 'Could not verify your access right now. Please try again.' });
  }

  try {
    const verdict = await isActiveBuyer(email);
    if (!verdict.ok) {
      console.warn(`[access] denied for ${email}: ${verdict.reason}`);
      return res.status(403).json({
        error: verdict.passEnded
          ? 'Your 2-week group pass has ended. Thanks for trying the Tin Man Sales Mentor! Email charles@cutfilestudio.com if you have any questions.'
          : 'Your Tin Man access isn’t active right now. If you think this is a mistake, contact support and we’ll get you back in.',
        code: ACCESS_REVOKED,
      });
    }
  } catch (err) {
    console.error('[access] entitlement check failed:', err?.message || err);
    return res.status(503).json({ error: 'Could not verify your access right now. Please try again.' });
  }

  req.buyer = { email: String(email).trim().toLowerCase() };
  return next();
}
