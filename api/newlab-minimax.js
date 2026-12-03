import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

const base = '/newlab/minimax';
const root = path.join(process.cwd(), 'private-content', 'newlab-minimax');
const cookieName = '__Secure-newlab_minimax';
const indexUrl = base + '/';
const interactiveUrl = base + '/interactive/';
const factoryInteractiveUrl = base + '/factory/interactive/';
const pageUrls = [indexUrl, interactiveUrl, base + '/video/', base + '/factory/', factoryInteractiveUrl];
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
  ['video/index.html', 'text/html; charset=utf-8'],
  ['factory/index.html', 'text/html; charset=utf-8'],
  ['factory/poster.jpg', 'image/jpeg'],
  ['factory/from-nothing-factory-1080p-music3.mp4', 'video/mp4'],
  ['factory/interactive/index.html', 'text/html; charset=utf-8'],
  ['factory/interactive/styles.css', 'text/css; charset=utf-8'],
  ['factory/interactive/dist/fonts.css', 'text/css; charset=utf-8'],
  ['factory/interactive/dist/film.js', 'text/javascript; charset=utf-8'],
  ['factory/interactive/assets/score.m4a', 'audio/mp4'],
  ['interactive/index.html', 'text/html; charset=utf-8'],
  ['interactive/styles.css', 'text/css; charset=utf-8'],
  ['interactive/interactive.css', 'text/css; charset=utf-8'],
  ['interactive/fonts.css', 'text/css; charset=utf-8'],
  ['interactive/scene.js', 'text/javascript; charset=utf-8'],
  ['interactive/media/mix.wav', 'audio/wav'],
  ['interactive/media/tail.mp4', 'video/mp4'],
  ['interactive/media/tail.webm', 'video/webm'],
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

function changeSession(res, value, maxAge, destination = indexUrl) {
  res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=${base}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`);
  res.statusCode = 303;
  res.setHeader('Location', destination);
  res.end();
}

async function showLogin(req, res, destination, status = 200, message = '') {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (req.method === 'HEAD') return res.end();
  const page = await readFile(path.join(root, 'login.html'), 'utf8');
  res.end(page.replace('{{login-action}}', destination).replace('<!-- feedback -->', message ? `<p class="error" role="alert">${message}</p>` : ''));
}

async function submitLogin(req, res, password, secret, destination) {
  const address = String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  if (failedLogins.size >= 2048) {
    for (const [key, attempt] of failedLogins) if (attempt.until <= now) failedLogins.delete(key);
  }
  const prior = failedLogins.get(address);
  const attempts = prior && prior.until > now ? prior : { count: 0, until: now + attemptWindow };
  if (attempts.count >= 10) {
    res.setHeader('Retry-After', Math.ceil((attempts.until - now) / 1000));
    return showLogin(req, res, destination, 429, 'Too many attempts. Try again in 15 minutes.');
  }
  if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    res.statusCode = 415;
    return res.end();
  }
  const supplied = typeof req.body === 'string' ? new URLSearchParams(req.body).get('password') : req.body?.password;
  if (typeof supplied !== 'string' || !equalText(supplied, password)) {
    attempts.count += 1;
    failedLogins.set(address, attempts);
    return showLogin(req, res, destination, 401, 'That password didn’t match. Try again.');
  }
  failedLogins.delete(address);
  const expiry = Math.floor(now / 1000) + sessionSeconds;
  changeSession(res, `${expiry}.${signature(expiry, secret)}`, sessionSeconds, destination);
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
  const type = resources.get(name);
  const media = type.startsWith('video/') || type.startsWith('audio/');
  if (media) res.setHeader('Accept-Ranges', 'bytes');
  let range;
  if (media && req.headers.range) {
    range = byteRange(req.headers.range, size);
    if (!range) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${size}`);
      return res.end();
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  }
  res.setHeader('Content-Type', type);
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
  const pathname = new URL(req.url, 'https://ciru.ai').pathname;
  const pageUrl = pageUrls.find(url => pathname === url || pathname === url + 'index.html' || pathname + '/' === url);
  if (pageUrl && pathname !== base && pathname + '/' === pageUrl) {
    res.statusCode = 308;
    res.setHeader('Location', pageUrl);
    return res.end();
  }
  const name = pageUrl ? pageUrl.slice(indexUrl.length) + 'index.html' : pathname.slice(indexUrl.length);
  // The interactive scene uses its supplied inline font files and data-URL favicon.
  const assetSources = pageUrl === interactiveUrl || pageUrl === factoryInteractiveUrl ? "'self' data:" : "'self'";
  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src ${assetSources}; media-src 'self'; font-src ${assetSources}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`);
  const logout = pathname === base + '/logout';
  if (!pageUrl && (!pathname.startsWith(indexUrl) || (!resources.has(name) && !logout))) {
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
    if (req.method === 'POST' && (pageUrl || logout)) {
      if (req.headers.origin !== 'https://' + req.headers.host) {
        res.statusCode = 403;
        return res.end();
      }
      if (logout) return changeSession(res, '', 0);
      return await submitLogin(req, res, password, secret, pageUrl);
    }
    if (logout || !['GET', 'HEAD'].includes(req.method)) {
      res.statusCode = 405;
      res.setHeader('Allow', logout ? 'POST' : pageUrl ? 'GET, HEAD, POST' : 'GET, HEAD');
      return res.end();
    }
    if (!hasSession(req.headers.cookie || '', secret)) {
      if (pageUrl) return await showLogin(req, res, pageUrl);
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
