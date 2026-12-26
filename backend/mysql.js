const mysql = require('mysql2/promise');

const url = new URL(process.env.MYSQL_URL);
if (url.protocol !== 'mysql:' || url.pathname.length < 2) {
    throw new Error('MYSQL_URL must be a MySQL connection URL with a database name.');
}
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
const disableTls = process.env.MYSQL_SSL_MODE === 'disabled';
const useTls = !disableTls && (!loopback || process.env.VERCEL || process.env.MYSQL_SSL_CA);
const pool = mysql.createPool({
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl: useTls
        ? { rejectUnauthorized: true, verifyIdentity: true, ...(process.env.MYSQL_SSL_CA && { ca: process.env.MYSQL_SSL_CA }) }
        : undefined,
    timezone: 'Z',
    connectionLimit: 3,
    idleTimeout: 10000,
    connectTimeout: 5000
});

module.exports = pool;
