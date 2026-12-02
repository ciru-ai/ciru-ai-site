import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

const base = '/newlab/minimax';
const root = path.join(process.cwd(), 'private-content', 'newlab-minimax');
const cookieName = '__Secure-newlab_minimax';
const sessionSeconds = 8 * 60 * 60;
const failedLogins = new Map();
const attemptWindow = 15 * 60 * 1000;
const resources = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['review.mp4', 'video/mp4'],
  ['poster.jpg', 'image/jpeg'],
  ['screen.css', 'text/css; charset=utf-8'],
  ['player.js', 'text/javascript; charset=utf-8'],
  ['geist.woff2', 'font/woff2'],
]);

function equalText(left, right) {
  const digest = (text) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(left), digest(right));
}

function signature(expiry, secret) {
  return createHmac('sha256', secret).update('newlab-minimax/' + expiry).digest('hex');
}

function hasSession(cookieHeader, secret) {
  const cookie = cookieHeader.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='));
  const token = cookie?.slice(cookieName.length + 1) || '';
  const match = /^(\d{10})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return false;
  const now = Math.floor(Date.now() / 1000);
  const expiry = Number(match[1]);
  return expiry > now && expiry <= now + sessionSeconds && equalText(match[2], signature(match[1], secret));
}

function changeSession(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=${base}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`);
  res.statusCode = 303;
  res.setHeader('Location', base + '/');
  res.end();
}

async function showLogin(req, res, status = 200, message = '') {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (req.method === 'HEAD') return res.end();
  const page = await readFile(path.join(root, 'login.html'), 'utf8');
  res.end(page.replace('<!-- feedback -->', message ? `<p class="error" role="alert">${message}</p>` : ''));
}

async function submitLogin(req, res, password, secret) {
  const address = String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  if (failedLogins.size >= 2048) {
    for (const [key, attempt] of failedLogins) if (attempt.until <= now) failedLogins.delete(key);
  }
  const prior = failedLogins.get(address);
  const attempts = prior && prior.until > now ? prior : { count: 0, until: now + attemptWindow };
  if (attempts.count >= 10) {
    res.setHeader('Retry-After', Math.ceil((attempts.until - now) / 1000));
    return showLogin(req, res, 429, 'Too many attempts. Try again in 15 minutes.');
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    res.statusCode = 415;
    return res.end();
  }
  const supplied = typeof req.body === 'string' ? new URLSearchParams(req.body).get('password') : req.body?.password;
  if (typeof supplied !== 'string' || !equalText(supplied, password)) {
    attempts.count += 1;
    failedLogins.set(address, attempts);
    return showLogin(req, res, 401, 'That password didn’t match. Try again.');
  }
  failedLogins.delete(address);
  const expiry = Math.floor(now / 1000) + sessionSeconds;
  changeSession(res, `${expiry}.${signature(expiry, secret)}`, sessionSeconds);
}

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return null;
  const start = match[1] ? first : Math.max(0, size - last);
  const end = match[1] && match[2] ? Math.min(last, size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

async function serveResource(req, res, name) {
  const file = path.join(root, name);
  const { size } = await stat(file);
  const video = name === 'review.mp4';
  if (video) res.setHeader('Accept-Ranges', 'bytes');
  let range;
  if (video && req.headers.range) {
    range = byteRange(req.headers.range, size);
    if (!range) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${size}`);
      return res.end();
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  }
  res.setHeader('Content-Type', resources.get(name));
  res.setHeader('Content-Length', range ? range.end - range.start + 1 : size);
  if (req.method === 'HEAD') return res.end();
  await pipeline(createReadStream(file, range), res);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; media-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  const pathname = new URL(req.url, 'https://ciru.ai').pathname;
  const index = pathname === base || pathname === base + '/' || pathname === base + '/index.html';
  const name = index ? 'index.html' : pathname.slice(base.length + 1);
  const logout = pathname === base + '/logout';
  if (!index && (!pathname.startsWith(base + '/') || (!resources.has(name) && !logout))) {
    res.statusCode = 404;
    return res.end();
  }
  const password = process.env.NEWLAB_MINIMAX_PASSWORD;
  const secret = process.env.NEWLAB_MINIMAX_SESSION_SECRET;
  if (!password || !secret) {
    res.statusCode = 503;
    return res.end('Room access is temporarily unavailable.');
  }
  try {
    if (req.method === 'POST' && (index || logout)) {
      if (req.headers.origin !== 'https://' + req.headers.host) {
        res.statusCode = 403;
        return res.end();
      }
      if (logout) return changeSession(res, '', 0);
      return await submitLogin(req, res, password, secret);
    }
    if (logout || !['GET', 'HEAD'].includes(req.method)) {
      res.statusCode = 405;
      res.setHeader('Allow', logout ? 'POST' : index ? 'GET, HEAD, POST' : 'GET, HEAD');
      return res.end();
    }
    if (!hasSession(req.headers.cookie || '', secret)) {
      if (index) return await showLogin(req, res);
      res.statusCode = 401;
      return res.end();
    }
    await serveResource(req, res, name);
  } catch (error) {
    if (req.aborted || res.destroyed) return;
    console.error('New Lab file unavailable:', error.code || 'read error');
    if (res.headersSent) return res.destroy();
    res.removeHeader('Content-Length');
    res.statusCode = 500;
    res.end('Unable to open this file.');
  }
}
