const mysql = Boolean(process.env.MYSQL_URL || process.env.DB_HOST);
const pool = mysql ? require('./mysql') : null;
const sqlite = !mysql && !process.env.VERCEL ? require('./database') : null;

function client(connection) {
    if (mysql) {
        return {
            async all(sql, params = []) {
                const [rows] = await connection.execute(sql, params);
                return rows;
            },
            async get(sql, params) {
                return (await this.all(sql, params))[0];
            },
            async run(sql, params = []) {
                const [result] = await connection.execute(sql, params);
                return { id: result.insertId, changes: result.affectedRows };
            }
        };
    }
    return {
        all(sql, params = []) {
            return new Promise((resolve, reject) => connection.all(sql, params,
                (error, rows) => error ? reject(error) : resolve(rows)));
        },
        get(sql, params = []) {
            return new Promise((resolve, reject) => connection.get(sql, params,
                (error, row) => error ? reject(error) : resolve(row)));
        },
        run(sql, params = []) {
            return new Promise((resolve, reject) => connection.run(sql, params, function (error) {
                if (error) reject(error);
                else resolve({ id: this.lastID, changes: this.changes });
            }));
        }
    };
}

async function transaction(work) {
    const connection = mysql ? await pool.getConnection() : sqlite.openConnection();
    const db = client(connection);
    try {
        if (mysql) await connection.beginTransaction();
        else await db.run('BEGIN IMMEDIATE');
        const result = await work(db);
        if (mysql) await connection.commit();
        else await db.run('COMMIT');
        return result;
    } catch (error) {
        if (mysql) await connection.rollback().catch(() => {});
        else await db.run('ROLLBACK').catch(() => {});
        throw error;
    } finally {
        if (mysql) connection.release();
        else await new Promise(resolve => connection.close(resolve));
    }
}

const connection = pool || sqlite;
const unavailable = () => Promise.reject(new Error('Configure the MySQL environment variables on Vercel.'));
module.exports = {
    ...(connection ? client(connection) : { all: unavailable, get: unavailable, run: unavailable }),
    configured: Boolean(connection),
    mysql,
    transaction
};
