// Almacenamiento de planes, turnos y configuración.
//   - Con DB_HOST definido: MySQL (hosting Node.js de GoDaddy y similares, donde el disco puede borrarse).
//   - Sin DB_HOST: archivo JSON en DATA_DIR (desarrollo local o servidores con disco persistente).
//
// Uso: store.run(escribe, async (db, save) => { ... })
// Los pedidos se atienden de a uno. En los de escritura, lo que no se confirme con save() se descarta.

const fs = require('fs');
const path = require('path');

const numOf = (id) => Number(String(id).replace(/\D/g, '')) || 0;

function createMutex() {
  let tail = Promise.resolve();
  return (fn) => {
    const result = tail.then(fn);
    tail = result.catch(() => {});
    return result;
  };
}

// ---------------------------------------------------------------- Archivo JSON
function fileStore({ dataDir, normalize }) {
  const file = path.join(dataDir, 'plans.json');
  const lock = createMutex();
  let db = null;

  const load = () => normalize(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  const write = () => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, file);
  };

  return {
    kind: 'file',
    location: file,
    async init() {
      fs.mkdirSync(dataDir, { recursive: true });
      db = load();
    },
    async ping() {},
    async close() {},
    run: (writes, fn) => lock(async () => {
      if (!db) db = load();
      let saved = false;
      try {
        return await fn(db, async () => { write(); saved = true; });
      } finally {
        if (writes && !saved) db = null; // se relee del disco: descarta cambios sin confirmar
      }
    }),
  };
}

// ---------------------------------------------------------------- MySQL
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS tl_meta (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    version BIGINT UNSIGNED NOT NULL,
    data LONGTEXT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS tl_records (
    id VARCHAR(20) NOT NULL PRIMARY KEY,
    kind VARCHAR(12) NOT NULL,
    data LONGTEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  "INSERT IGNORE INTO tl_meta (id, version, data) VALUES (1, 1, '{}')",
];

const metaOf = (db) => JSON.stringify({ seq: db.seq, apptSeq: db.apptSeq, settings: db.settings });
function recordsOf(db) {
  const out = new Map();
  for (const p of db.plans) out.set(p.code, { kind: 'plan', data: JSON.stringify(p) });
  for (const a of db.appointments) out.set(a.id, { kind: 'turno', data: JSON.stringify(a) });
  return out;
}

// Formas de conectarse, de la más segura a la menos. Se usa la primera que el servidor admita.
const TLS_MODES = [
  { tls: 'verificado', ssl: { verifyIdentity: true } },
  // MySQL suele traer un certificado propio: la conexión va cifrada, pero no se puede comprobar quién lo emitió
  { tls: 'cifrado', ssl: { rejectUnauthorized: false } },
  { tls: 'sin cifrar' },
];
const TLS_ERRORS = new Set(['HANDSHAKE_SSL_ERROR', 'HANDSHAKE_NO_SSL_SUPPORT']);
const isLocal = (host) => host === 'localhost' || host === '::1' || /^127\./.test(host);

function mysqlStore({ env, normalize }) {
  const missing = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].filter((k) => env[k] === undefined);
  if (missing.length) throw new Error('Faltan variables de la base de datos: ' + missing.join(', '));
  const mysql = require('mysql2/promise');
  const options = {
    host: env.DB_HOST,
    port: Number(env.DB_PORT) || 3306,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    charset: 'utf8mb4',
    connectionLimit: 4,
    connectTimeout: 10000,
    enableKeepAlive: true,
  };
  let pool = null;
  let mode = null;

  async function connect() {
    for (const candidate of TLS_MODES) {
      const { tls, ssl } = candidate;
      const config = { ...options, ...(ssl ? { ssl } : {}) };
      // Sin cifrado, el driver solo manda la clave si el servidor está en esta misma máquina
      // o si se acepta el riesgo a propósito con DB_ALLOW_PUBLIC_KEY=1 (red privada de confianza)
      if (!ssl && (isLocal(env.DB_HOST) || env.DB_ALLOW_PUBLIC_KEY === '1')) config.allowPublicKeyRetrieval = true;
      const attempt = mysql.createPool(config);
      try {
        await attempt.query('SELECT 1');
        pool = attempt;
        mode = tls;
        if (tls !== 'verificado') console.log(`Base de datos: conexión ${tls === 'cifrado' ? 'cifrada, con certificado propio del servidor' : 'SIN cifrar'}`);
        return;
      } catch (e) {
        await attempt.end().catch(() => {});
        if (!ssl || !TLS_ERRORS.has(e.code)) throw e;
        console.log(`Base de datos: conexión con TLS ${tls} no disponible (${e.message})`);
      }
    }
  }
  const lock = createMutex();
  let cache = null; // { version, db, records }

  async function load(conn, version) {
    const [[meta]] = await conn.query('SELECT data FROM tl_meta WHERE id = 1');
    const [rows] = await conn.query('SELECT id, kind, data FROM tl_records');
    rows.sort((a, b) => numOf(a.id) - numOf(b.id));
    const pick = (kind) => rows.filter((r) => r.kind === kind).map((r) => JSON.parse(r.data));
    const db = normalize({ ...JSON.parse(meta.data), plans: pick('plan'), appointments: pick('turno') });
    cache = { version, db, records: new Map(rows.map((r) => [r.id, r.data])) };
  }

  // Una conexión que quedó inactiva pudo haberse cortado: se reintenta una vez con otra
  async function open(writes, retry = true) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // FOR UPDATE: solo un proceso escribe a la vez (la vista previa y el sitio publicado comparten base)
      const [[row]] = await conn.query('SELECT version FROM tl_meta WHERE id = 1' + (writes ? ' FOR UPDATE' : ''));
      return { conn, version: Number(row.version) };
    } catch (e) {
      conn.destroy();
      if (retry && e.fatal) return open(writes, false);
      throw e;
    }
  }

  async function commit(conn, version) {
    const next = recordsOf(cache.db);
    const changed = [...next].filter(([id, r]) => cache.records.get(id) !== r.data);
    const removed = [...cache.records.keys()].filter((id) => !next.has(id));
    for (const [id, r] of changed) {
      await conn.execute(
        'INSERT INTO tl_records (id, kind, data) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)',
        [id, r.kind, r.data],
      );
    }
    for (const id of removed) await conn.execute('DELETE FROM tl_records WHERE id = ?', [id]);
    await conn.execute('UPDATE tl_meta SET version = ?, data = ? WHERE id = 1', [version + 1, metaOf(cache.db)]);
    await conn.commit();
    cache.version = version + 1;
    cache.records = new Map([...next].map(([id, r]) => [id, r.data]));
  }

  return {
    kind: 'mysql',
    location: `MySQL · ${env.DB_NAME}`,
    get tls() { return mode; },
    async init() {
      if (!pool) await connect();
      for (const sql of SCHEMA) await pool.query(sql);
    },
    async ping() { await pool.query('SELECT 1'); },
    async close() { if (pool) await pool.end(); },
    run: (writes, fn) => lock(async () => {
      const { conn, version } = await open(writes);
      let saved = false;
      let failed = true;
      try {
        if (!cache || cache.version !== version) await load(conn, version);
        const result = await fn(cache.db, async () => { await commit(conn, version); saved = true; });
        if (!saved) await conn.rollback();
        failed = false;
        return result;
      } finally {
        if (failed || (writes && !saved)) cache = null; // descarta cambios sin confirmar
        if (failed) conn.destroy(); else conn.release();
      }
    }),
  };
}

function createStore({ dataDir, normalize, env = process.env }) {
  return env.DB_HOST ? mysqlStore({ env, normalize }) : fileStore({ dataDir, normalize });
}

module.exports = { createStore };
