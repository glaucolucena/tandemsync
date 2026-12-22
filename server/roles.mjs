// Who may do what in a vault. A personal vault belongs to one account; a shared
// one has members, each an admin, an editor or a reader.
export const ROLES = ["admin", "editor", "reader"];

const addColumn = (db, table, column, type) => {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
};

export function initRoles(db) {
  addColumn(db, "users", "is_owner", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "vaults", "owner", "TEXT");
  addColumn(db, "vaults", "shared", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "invites", "user", "TEXT");
  db.exec("CREATE TABLE IF NOT EXISTS members (vault TEXT NOT NULL, login TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY (vault, login))");
}

/** The account that manages the other accounts: the first one ever created. */
export function serverOwner(db) {
  const row = db.prepare("SELECT login FROM users WHERE is_owner=1").get();
  if (row) return row.login;
  const first = db.prepare("SELECT login FROM users ORDER BY created_at, login LIMIT 1").get();
  if (first) db.prepare("UPDATE users SET is_owner=1 WHERE login=?").run(first.login);
  return first?.login ?? null;
}

// A vault nobody claimed yet (made before accounts, or on the command line)
// is personal and belongs to the server owner.
export function vaultInfo(db, name) {
  const row = db.prepare("SELECT owner, shared FROM vaults WHERE name=?").get(name);
  return { owner: row?.owner ?? serverOwner(db), shared: Boolean(row?.shared) };
}

export function claimVault(db, name, owner = serverOwner(db)) {
  db.prepare("INSERT OR IGNORE INTO vaults(name,created_at) VALUES(?,?)").run(name, Date.now());
  db.prepare("UPDATE vaults SET owner=? WHERE name=? AND owner IS NULL").run(owner, name);
}

export const membersOf = (db, vault) => db.prepare("SELECT login, role FROM members WHERE vault=? ORDER BY login").all(vault).map((m) => ({ ...m }));

export function roleOf(db, vault, login) {
  const info = vaultInfo(db, vault);
  if (!info.shared) return info.owner === login ? "admin" : null;
  return db.prepare("SELECT role FROM members WHERE vault=? AND login=?").get(vault, login)?.role ?? null;
}

export const setMember = (db, vault, login, role) =>
  db.prepare("INSERT INTO members(vault,login,role) VALUES(?,?,?) ON CONFLICT(vault,login) DO UPDATE SET role=excluded.role").run(vault, login, role);

/** A device's role follows its account. Accesses without one predate accounts and may write. */
export const deviceRole = (db, vault, user) => (user ? roleOf(db, vault, user) : "editor");
