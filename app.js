const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./backend/data');
const multer = require('multer');
const fs = require('fs');
const { randomUUID } = require('node:crypto');

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter(req, file, callback) {
        if (!imageTypes.has(file.mimetype)) return callback(new Error('Upload a JPEG, PNG, WebP or GIF image.'));
        callback(null, true);
    }
});
const app = express();

function cookie(req, name) {
    return req.headers.cookie?.split('; ').find(value => value.startsWith(name + '='))?.slice(name.length + 1);
}

function requireStaff(req, res, next) {
    if (!req.staff) return res.status(401).json({ error: 'Staff sign-in required' });
    next();
}

function requireAdmin(req, res, next) {
    if (req.staff?.role !== 'admin') return res.status(403).json({ error: 'Admin sign-in required' });
    next();
}

app.set('trust proxy', 'loopback, linklocal, uniquelocal');
app.use(cors());
app.use(express.json());
async function staffSession(req) {
    const token = cookie(req, 'staff_session');
    if (!token || !/^[0-9a-f-]{36}$/.test(token)) return undefined;
    return db.get('SELECT role FROM staff_sessions WHERE token = ? AND expires_at > ?', [token, Date.now()]);
}

app.use('/api', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!db.configured) return res.status(503).json({ error: 'MySQL configuration is required.' });
    req.staff = await staffSession(req);
    next();
});

const frontend = path.join(__dirname, 'frontend');
const staffPages = new Set(['/login.html', '/staff.html', '/kitchen.html', '/admin.html', '/order_count.html']);
app.get([...staffPages], async (req, res) => {
    res.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'private, no-store' });
    const page = req.path.toLowerCase().replace(/\/$/, '');
    if (page !== '/login.html') {
        const staff = await staffSession(req);
        if (!staff) return res.redirect('/login.html?next=' + encodeURIComponent(page));
        if (staff.role === 'kitchen' && page !== '/kitchen.html') return res.redirect('/kitchen.html');
        if (['/admin.html', '/order_count.html'].includes(page) && staff.role !== 'admin') {
            return res.redirect('/staff.html');
        }
    }
    res.sendFile(path.join(frontend, page.slice(1)));
});

const publicOrigin = process.env.PUBLIC_SITE_URL
    ? new URL(process.env.PUBLIC_SITE_URL).origin
    : null;

app.get(['/','/index.html', '/customer.html'], (req, res) => {
    const customerPage = req.path === '/customer.html';
    const page = fs.readFileSync(path.join(frontend, customerPage ? 'customer.html' : 'index.html'), 'utf8');
    const canonical = publicOrigin ? `<link rel="canonical" href="${publicOrigin}${customerPage ? '/customer.html' : '/'}">` : '';
    if (!publicOrigin) res.set('X-Robots-Tag', 'noindex');
    res.type('html').send(page.replace('<!-- canonical URL -->', canonical));
});

app.get('/robots.txt', (req, res) => {
    res.type('text').send(publicOrigin
        ? `User-agent: *
Disallow: /api/
Sitemap: ${publicOrigin}/sitemap.xml
`
        : 'User-agent: *\nDisallow: /\n');
});

app.get('/sitemap.xml', (req, res) => {
    if (!publicOrigin) return res.sendStatus(404);
    res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${publicOrigin}/</loc></url><url><loc>${publicOrigin}/customer.html</loc></url></urlset>`);
});

app.use(express.static(path.join(__dirname, 'public'), { redirect: false }));
app.use('/uploads', express.static(path.join(frontend, 'uploads'), { redirect: false }));

app.get('/media/:id', async (req, res) => {
    if (!db.configured) return res.sendStatus(503);
    const image = await db.get('SELECT content_type, data FROM menu_images WHERE id = ?', [req.params.id]);
    if (!image) return res.sendStatus(404);
    res.set({ 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.type(image.content_type).send(image.data);
});

function cookieOptions(req) {
    return { httpOnly: true, sameSite: 'lax', secure: Boolean(process.env.VERCEL) || req.secure };
}


// --- LOGIN ---
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ success: false, message: 'Enter your username and password.' });
    }
    const row = await db.get('SELECT * FROM users WHERE username = ?', [username]);
    const configuredPassword = { admin: process.env.ADMIN_PASSWORD, staff: process.env.STAFF_PASSWORD,
        kitchen: process.env.KITCHEN_PASSWORD }[row?.role];
    const expectedPassword = configuredPassword || (publicOrigin || db.mysql || process.env.VERCEL ? null : row?.password);
    if (!row || !expectedPassword || password !== expectedPassword) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    const session = randomUUID();
    const maxAge = 8 * 60 * 60 * 1000;
    const now = Date.now();
    await db.run('DELETE FROM staff_sessions WHERE expires_at <= ? OR token = ?', [now, cookie(req, 'staff_session') ?? null]);
    await db.run('INSERT INTO staff_sessions (token, role, expires_at) VALUES (?, ?, ?)', [session, row.role, now + maxAge]);
    res.cookie('staff_session', session, { ...cookieOptions(req), maxAge });
    res.json({ success: true, user: { id: row.id, username: row.username, role: row.role } });
});

app.post('/api/logout', async (req, res) => {
    const session = cookie(req, 'staff_session');
    if (session) await db.run('DELETE FROM staff_sessions WHERE token = ?', [session]);
    res.clearCookie('staff_session', cookieOptions(req));
    res.json({ success: true });
});

app.get('/api/categories', async (req, res) => {
    res.json(await db.all('SELECT * FROM categories ORDER BY id'));
});

app.get('/api/menu', async (req, res) => {
    const rows = await db.all(`SELECT m.*, c.name AS category_name FROM menu_items m
        LEFT JOIN categories c ON m.category_id = c.id WHERE m.available = 1 ORDER BY m.id`);
    res.json(rows.map(row => ({ ...row, price: Number(row.price) })));
});

async function storeImage(tx, file) {
    const id = randomUUID();
    await tx.run('INSERT INTO menu_images (id, content_type, data) VALUES (?, ?, ?)', [id, file.mimetype, file.buffer]);
    return '/media/' + id;
}

function menuValues(body) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const price = Number(body.price);
    const category = Number(body.category_id);
    if (!name || name.length > 160 || body.price == null || body.price === '' ||
        !Number.isFinite(price) || price < 0 || price > 99999999.99 || !Number.isInteger(category) || category < 1) {
        return null;
    }
    return [name, body.description ?? '', price, category];
}

app.post('/api/menu', requireAdmin, upload.single('image'), async (req, res) => {
    const values = menuValues(req.body || {});
    if (!values) return res.status(400).json({ error: 'Enter a valid name, price and category.' });
    const id = await db.transaction(async tx => {
        const image = req.file ? await storeImage(tx, req.file) : null;
        const result = await tx.run('INSERT INTO menu_items (name, description, price, category_id, image_url) VALUES (?, ?, ?, ?, ?)',
            [...values, image]);
        return result.id;
    });
    res.json({ id, message: 'Item added' });
});

app.put('/api/menu/:id', requireAdmin, upload.single('image'), async (req, res) => {
    const values = menuValues(req.body || {});
    if (!values) return res.status(400).json({ error: 'Enter a valid name, price and category.' });
    const updated = await db.transaction(async tx => {
        const row = await tx.get('SELECT image_url FROM menu_items WHERE id = ?' + (db.mysql ? ' FOR UPDATE' : ''), [req.params.id]);
        if (!row) return false;
        const image = req.file ? await storeImage(tx, req.file) : row.image_url;
        await tx.run('UPDATE menu_items SET name = ?, description = ?, price = ?, category_id = ?, image_url = ? WHERE id = ?',
            [...values, image, req.params.id]);
        if (req.file && row.image_url?.startsWith('/media/')) {
            await tx.run('DELETE FROM menu_images WHERE id = ?', [row.image_url.slice(7)]);
        }
        return true;
    });
    if (!updated) return res.status(404).json({ error: 'Item not found' });
    res.json({ message: 'Item updated' });
});

app.delete('/api/menu/:id', requireAdmin, async (req, res) => {
    await db.run('UPDATE menu_items SET available = 0 WHERE id = ?', [req.params.id]);
    res.json({ message: 'Deleted' });
});

// --- ORDERS ---
app.get(['/api/orders', '/api/my-orders'], async (req, res, next) => {
    const guest = req.path.toLowerCase().replace(/\/$/, '') === '/api/my-orders';
    const guestSession = cookie(req, 'guest_session');
    if (!guest && !req.staff) return requireStaff(req, res, next);
    if (guest && !guestSession) return res.json([]);
    const kitchen = !guest && req.staff.role === 'kitchen';
    const where = guest ? ' WHERE guest_session = ?' : kitchen ? " WHERE status = 'Preparing'" : '';
    const orders = await db.all('SELECT * FROM orders' + where + ' ORDER BY created_at DESC, id DESC',
        guest ? [guestSession] : []);
    const itemRows = await db.all(`SELECT oi.*, m.name FROM order_items oi
        JOIN orders o ON o.id = oi.order_id LEFT JOIN menu_items m ON oi.menu_item_id = m.id${where} ORDER BY oi.id`,
        guest ? [guestSession] : []);
    const grouped = new Map();
    for (const item of itemRows) {
        if (!grouped.has(item.order_id)) grouped.set(item.order_id, []);
        grouped.get(item.order_id).push({ ...item, price: Number(item.price) });
    }
    res.json(orders.map(order => {
        delete order.guest_session;
        if (guest || kitchen) {
            delete order.contact_phone;
            delete order.delivery_address;
        }
        return { ...order, total_price: Number(order.total_price), items: grouped.get(order.id) || [] };
    }));
});

function validItems(items) {
    return Array.isArray(items) && items.length > 0 && items.length <= 100 && items.every(item =>
        item && Number.isSafeInteger(item.menu_item_id) &&
        Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 100);
}

async function priceOrder(tx, items, orderId = null) {
    const ids = items.map(item => item.menu_item_id);
    const menu = await tx.all(`SELECT id, price FROM menu_items WHERE available = 1 AND id IN (${ids.map(() => '?').join(',')})`, ids);
    const prices = new Map(menu.map(item => [item.id, Number(item.price)]));
    if (orderId !== null) {
        // Keep historical prices for items already in this draft.
        const previous = await tx.all('SELECT menu_item_id, price FROM order_items WHERE order_id = ?', [orderId]);
        for (const item of previous) prices.set(item.menu_item_id, Number(item.price));
    }
    if (ids.some(id => !prices.has(id))) return null;
    return items.map(item => ({ ...item, price: prices.get(item.menu_item_id) }));
}

async function insertItems(tx, orderId, items) {
    const placeholders = items.map(() => '(?, ?, ?, ?)').join(',');
    const values = items.flatMap(item => [orderId, item.menu_item_id, item.quantity, item.price]);
    await tx.run(`INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES ${placeholders}`, values);
}

function orderTotal(items) {
    return items.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100;
}

app.post('/api/orders', async (req, res) => {
    if (req.staff?.role === 'kitchen') return res.sendStatus(403);
    const body = req.body || {};
    const { table_number, items, fulfillment = 'dine-in' } = body;
    const customer = typeof body.customer_name === 'string' ? body.customer_name.trim().slice(0, 100) : '';
    const phone = typeof body.contact_phone === 'string' ? body.contact_phone.trim() : '';
    const address = typeof body.delivery_address === 'string' ? body.delivery_address.trim() : '';
    if (!['dine-in', 'takeaway', 'delivery'].includes(fulfillment) ||
        (fulfillment === 'dine-in' && (!Number.isInteger(table_number) || table_number < 1 || table_number > 4294967295)) ||
        (fulfillment !== 'dine-in' && (!customer || !/^\+?[0-9]{10,15}$/.test(phone))) ||
        (fulfillment === 'delivery' && (address.length < 10 || address.length > 500)) || !validItems(items)) {
        return res.status(400).json({ error: 'Check your order details and quantities.' });
    }
    const orderStatus = req.staff && body.status !== 'Pending' ? 'Preparing' : 'Pending';
    const previousSession = cookie(req, 'guest_session');
    const guestSession = orderStatus === 'Pending'
        ? (/^[0-9a-f-]{36}$/.test(previousSession ?? '') ? previousSession : randomUUID())
        : null;
    const orderId = await db.transaction(async tx => {
        const priced = await priceOrder(tx, items);
        if (!priced) return null;
        const result = await tx.run(`INSERT INTO orders (table_number, total_price, customer_name, status, fulfillment,
            contact_phone, delivery_address, guest_session) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [fulfillment === 'dine-in' ? table_number : null, orderTotal(priced), customer, orderStatus, fulfillment,
                fulfillment === 'dine-in' ? null : phone, fulfillment === 'delivery' ? address : null, guestSession]);
        await insertItems(tx, result.id, priced);
        return result.id;
    });
    if (orderId === null) return res.status(400).json({ error: 'An item is no longer available.' });
    if (guestSession) res.cookie('guest_session', guestSession, cookieOptions(req));
    res.json({ success: true, orderId });
});

app.put('/api/orders/:id/status', requireStaff, async (req, res) => {
    const { status, payment_method } = req.body || {};
    const kitchen = req.staff.role === 'kitchen';
    if (kitchen && (status !== 'Ready' || payment_method)) return res.sendStatus(403);
    if (!['Preparing', 'Ready', 'Out for delivery', 'Served', 'Paid', 'Declined'].includes(status) ||
        (payment_method != null && (typeof payment_method !== 'string' || payment_method.length > 32))) return res.sendStatus(400);

    const archived = await db.transaction(async tx => {
        let sql = "UPDATE orders SET status = ?, payment_method = COALESCE(?, payment_method) WHERE id = ? AND status != 'Paid'";
        if (status === 'Declined') sql += " AND status = 'Pending'";
        if (kitchen) sql += " AND status = 'Preparing'";
        if (status === 'Out for delivery') sql += " AND fulfillment = 'delivery' AND status = 'Ready'";
        const result = await tx.run(sql, [status, payment_method ?? null, req.params.id]);
        if (status !== 'Paid' || result.changes === 0) return false;

        const order = await tx.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
        const items = await tx.all(`SELECT i.quantity, m.name FROM order_items i
            LEFT JOIN menu_items m ON m.id = i.menu_item_id WHERE i.order_id = ? ORDER BY i.id`, [order.id]);
        const summary = items.map(item => `${item.quantity}x ${item.name || 'Menu item'}`).join(', ');
        await tx.run(`INSERT INTO payments (order_id, table_number, customer_name, items, total_price, payment_method)
            VALUES (?, ?, ?, ?, ?, ?)`, [order.id, order.table_number, order.customer_name, summary,
                order.total_price, order.payment_method || 'Cash']);
        return true;
    });
    res.json({ success: true, ...(status === 'Paid' && { archived }) });
});

// Use the same UTC boundaries for SQLite and MySQL.
function dateBoundary(days) {
    return db.mysql ? `DATE_SUB(UTC_DATE(), INTERVAL ${days} DAY)` : `date('now', '-${days} days')`;
}
app.get('/api/payments/stats', requireAdmin, async (req, res) => {
    const sql = `
        SELECT
            SUM(CASE WHEN date(created_at) = ${dateBoundary(0)} THEN total_price * 1.05 ELSE 0 END) as today,
            COUNT(CASE WHEN date(created_at) = ${dateBoundary(0)} THEN 1 END) as today_count,
            SUM(CASE WHEN date(created_at) = ${dateBoundary(0)} AND payment_method = 'Scanner' THEN total_price * 1.05 ELSE 0 END) as today_scanner,
            SUM(CASE WHEN date(created_at) = ${dateBoundary(0)} AND (payment_method IS NULL OR payment_method != 'Scanner') THEN total_price * 1.05 ELSE 0 END) as today_cash,

            SUM(CASE WHEN date(created_at) >= ${dateBoundary(7)} THEN total_price * 1.05 ELSE 0 END) as weekly,
            COUNT(CASE WHEN date(created_at) >= ${dateBoundary(7)} THEN 1 END) as weekly_count,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(7)} AND payment_method = 'Scanner' THEN total_price * 1.05 ELSE 0 END) as weekly_scanner,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(7)} AND (payment_method IS NULL OR payment_method != 'Scanner') THEN total_price * 1.05 ELSE 0 END) as weekly_cash,

            SUM(CASE WHEN date(created_at) >= ${dateBoundary(30)} THEN total_price * 1.05 ELSE 0 END) as monthly,
            COUNT(CASE WHEN date(created_at) >= ${dateBoundary(30)} THEN 1 END) as monthly_count,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(30)} AND payment_method = 'Scanner' THEN total_price * 1.05 ELSE 0 END) as monthly_scanner,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(30)} AND (payment_method IS NULL OR payment_method != 'Scanner') THEN total_price * 1.05 ELSE 0 END) as monthly_cash,

            SUM(CASE WHEN date(created_at) >= ${dateBoundary(365)} THEN total_price * 1.05 ELSE 0 END) as yearly,
            COUNT(CASE WHEN date(created_at) >= ${dateBoundary(365)} THEN 1 END) as yearly_count,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(365)} AND payment_method = 'Scanner' THEN total_price * 1.05 ELSE 0 END) as yearly_scanner,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(365)} AND (payment_method IS NULL OR payment_method != 'Scanner') THEN total_price * 1.05 ELSE 0 END) as yearly_cash
        FROM payments
    `;
    const row = await db.get(sql);
    res.json({
            today: Number(row.today || 0),
            today_count: Number(row.today_count || 0),
            today_scanner: Number(row.today_scanner || 0),
            today_cash: Number(row.today_cash || 0),
            weekly: Number(row.weekly || 0),
            weekly_count: Number(row.weekly_count || 0),
            weekly_scanner: Number(row.weekly_scanner || 0),
            weekly_cash: Number(row.weekly_cash || 0),
            monthly: Number(row.monthly || 0),
            monthly_count: Number(row.monthly_count || 0),
            monthly_scanner: Number(row.monthly_scanner || 0),
            monthly_cash: Number(row.monthly_cash || 0),
            yearly: Number(row.yearly || 0),
            yearly_count: Number(row.yearly_count || 0),
            yearly_scanner: Number(row.yearly_scanner || 0),
            yearly_cash: Number(row.yearly_cash || 0)
        });
});

app.get('/api/payments/history', requireAdmin, async (req, res) => {
    const sql = `SELECT p.*, o.fulfillment FROM payments p LEFT JOIN orders o ON p.order_id = o.id
                 ORDER BY p.created_at DESC`;
    const rows = await db.all(sql);
    res.json(rows.map(row => ({ ...row, total_price: Number(row.total_price) })));
});

app.delete('/api/payments/:id', requireAdmin, async (req, res) => {
    await db.run('DELETE FROM payments WHERE id = ?', [req.params.id]);
    res.json({ message: 'Deleted' });
});

// --- ONLINE PAYMENT HISTORY (SCANNER ONLY) ---
app.get('/api/payments/online/stats', requireAdmin, async (req, res) => {
    const sql = `
        SELECT
            SUM(CASE WHEN date(created_at) = ${dateBoundary(0)} THEN total_price * 1.05 ELSE 0 END) as today,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(7)} THEN total_price * 1.05 ELSE 0 END) as weekly,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(30)} THEN total_price * 1.05 ELSE 0 END) as monthly,
            SUM(CASE WHEN date(created_at) >= ${dateBoundary(365)} THEN total_price * 1.05 ELSE 0 END) as yearly
        FROM payments
        WHERE payment_method = 'Scanner'
    `;
    const row = await db.get(sql);
    res.json({
            today: Number(row.today || 0),
            weekly: Number(row.weekly || 0),
            monthly: Number(row.monthly || 0),
            yearly: Number(row.yearly || 0)
        });
});

app.get('/api/payments/online/history', requireAdmin, async (req, res) => {
    const sql = `SELECT p.*, o.fulfillment FROM payments p LEFT JOIN orders o ON p.order_id = o.id
                 WHERE p.payment_method = 'Scanner' ORDER BY p.created_at DESC`;
    const rows = await db.all(sql);
    res.json(rows.map(row => ({ ...row, total_price: Number(row.total_price) })));
});

// Staff review finalizes an existing guest request.
app.put('/api/orders/:id', requireStaff, async (req, res) => {
    if (req.staff.role === 'kitchen') return res.sendStatus(403);
    const { table_number, items, customer_name } = req.body || {};
    if (!validItems(items)) return res.status(400).json({ error: 'Check your order items.' });

    const result = await db.transaction(async tx => {
        const existing = await tx.get('SELECT status, fulfillment FROM orders WHERE id = ?' + (db.mysql ? ' FOR UPDATE' : ''), [req.params.id]);
        if (!existing || existing.status !== 'Pending') return 409;
        if (existing.fulfillment === 'dine-in' && (!Number.isInteger(table_number) || table_number < 1 || table_number > 4294967295)) return 400;
        const priced = await priceOrder(tx, items, req.params.id);
        if (!priced) return 400;

        await tx.run(`UPDATE orders SET table_number = ?, total_price = ?, customer_name = ?, status = 'Preparing' WHERE id = ?`,
            [existing.fulfillment === 'dine-in' ? table_number : null, orderTotal(priced),
                typeof customer_name === 'string' ? customer_name.trim().slice(0, 100) : '', req.params.id]);
        await tx.run('DELETE FROM order_items WHERE order_id = ?', [req.params.id]);
        await insertItems(tx, req.params.id, priced);
        return 200;
    });
    if (result !== 200) return res.status(result).json({ error: 'The order was already reviewed or has invalid details.' });
    res.json({ success: true, message: 'Order updated' });
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError || error.message?.startsWith('Upload a ')) {
        return res.status(400).json({ error: 'Use a JPEG, PNG, WebP or GIF image under 3 MB.' });
    }
    console.error('Request failed:', error.code || error.name);
    res.status(error.status === 400 ? 400 : 500).json({ error: 'The request could not be completed.' });
});

module.exports = app;
