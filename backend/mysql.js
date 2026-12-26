const mysql = require('mysql2/promise');

function connectionSettings() {
    const { DB_HOST, DB_PORT = '3306', DB_NAME, DB_USER, DB_PASSWORD, MYSQL_URL } = process.env;
    if (DB_HOST && DB_NAME && DB_USER && DB_PASSWORD) {
        return { host: DB_HOST, port: Number(DB_PORT), database: DB_NAME, user: DB_USER, password: DB_PASSWORD };
    }
    if (!MYSQL_URL) throw new Error('Set DB_HOST, DB_NAME, DB_USER and DB_PASSWORD.');
    const url = new URL(MYSQL_URL);
    if (url.protocol !== 'mysql:' || url.pathname.length < 2) {
        throw new Error('MYSQL_URL must be a MySQL connection URL with a database name.');
    }
    return {
        host: url.hostname.replace(/^\[|\]$/g, ''),
        port: Number(url.port || 3306),
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.slice(1))
    };
}

const settings = connectionSettings();
if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535) {
    throw new Error('The MySQL port must be between 1 and 65535.');
}
const loopback = ['localhost', '127.0.0.1', '::1'].includes(settings.host);
const disableTls = process.env.MYSQL_SSL_MODE === 'disabled';
const useTls = !disableTls && (!loopback || process.env.VERCEL || process.env.MYSQL_SSL_CA);
const pool = mysql.createPool({
    ...settings,
    ssl: useTls
        ? { rejectUnauthorized: true, verifyIdentity: true, ...(process.env.MYSQL_SSL_CA && { ca: process.env.MYSQL_SSL_CA }) }
        : undefined,
    timezone: 'Z',
    connectionLimit: 3,
    idleTimeout: 10000,
    connectTimeout: 5000
});

module.exports = pool;
