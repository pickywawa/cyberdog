// The SQL of the database views (overview, databases, tables, columns, preview, activity, users, grants, logs) for
// PostgreSQL and MySQL / MariaDB. Every name is quoted, every number checked.
import { int } from './common'
import { myId, myLit, pgId, pgLit } from './sql'

export interface Page {
  limit?: number
  offset?: number
}

export interface Queries {
  overview(): string[]
  databases(): string[]
  tables(db?: string): string[]
  columns(db?: string, schema?: string, table?: string): string[]
  preview(db?: string, schema?: string, table?: string, page?: Page): string[]
  activity(): string[]
  kill(id: unknown, hard?: boolean): string[]
  users(): string[]
  grants(db?: string, user?: string, host?: string): string[]
  logInfo(): string[]
}

const PG_GRANTS = (user: string | undefined): string[] => {
  const who = pgLit(user)
  const privilege = (name: string): string =>
    `CASE WHEN has_database_privilege(${who}, d.datname, '${name}') THEN '${name}' END`
  return [
    `SELECT d.datname AS database, concat_ws(', ', ${privilege('CONNECT')},
  ${privilege('CREATE')}, ${privilege('TEMP')}) AS privileges,
  pg_get_userbyid(d.datdba) = ${who} AS owner FROM pg_database d WHERE NOT d.datistemplate ORDER BY 1`,
    `SELECT n.nspname AS schema, c.relname AS "table", CASE WHEN pg_get_userbyid(c.relowner) = ${who} THEN 'OWNER' ELSE string_agg(DISTINCT a.privilege_type, ', ') END AS privileges
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace LEFT JOIN LATERAL aclexplode(c.relacl) a ON true
WHERE c.relkind IN ('r', 'p', 'v', 'm') AND n.nspname NOT IN ('pg_catalog', 'information_schema')
  AND (pg_get_userbyid(c.relowner) = ${who} OR a.grantee = (SELECT oid FROM pg_roles WHERE rolname = ${who}))
GROUP BY 1, 2, c.relowner ORDER BY 1, 2`,
  ]
}

const PG: Queries = {
  overview: () => [
    `SELECT current_setting('server_version') AS version, pg_postmaster_start_time() AS started, current_setting('max_connections')::int AS max_connections,
  (SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend') AS connections,
  (SELECT sum(pg_database_size(datname)) FROM pg_database WHERE has_database_privilege(datname, 'CONNECT')) AS size,
  (SELECT round(100 * sum(blks_hit) / nullif(sum(blks_hit + blks_read), 0), 1) FROM pg_stat_database) AS cache_hit,
  current_user AS login, (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS superuser, current_setting('port') AS port`,
  ],
  databases: () => [
    `SELECT d.datname AS name, CASE WHEN has_database_privilege(d.datname, 'CONNECT') THEN pg_database_size(d.datname) END AS size,
  pg_get_userbyid(d.datdba) AS owner, pg_encoding_to_char(d.encoding) AS encoding, d.datcollate AS collation,
  (SELECT count(*) FROM pg_stat_activity a WHERE a.datname = d.datname) AS connections
FROM pg_database d WHERE NOT d.datistemplate ORDER BY 1`,
  ],
  tables: () => [
    `SELECT n.nspname AS schema, c.relname AS name, CASE c.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'table' WHEN 'v' THEN 'view' WHEN 'm' THEN 'matview' WHEN 'f' THEN 'foreign' END AS kind,
  CASE WHEN c.relkind IN ('r', 'p', 'm') THEN coalesce(s.n_live_tup, greatest(c.reltuples, 0))::bigint END AS rows, pg_total_relation_size(c.oid) AS size
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%' AND NOT c.relispartition
ORDER BY n.nspname = 'public' DESC, 1, 2`,
  ],
  columns: (_db, schema, table) => [
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, NOT a.attnotnull AS nullable, pg_get_expr(d.adbin, d.adrelid) AS "default",
  EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY (i.indkey)) AS pk
FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE a.attrelid = ${pgLit(pgId(schema) + '.' + pgId(table))}::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`,
    `SELECT indexname AS name, indexdef AS definition FROM pg_indexes WHERE schemaname = ${pgLit(schema)} AND tablename = ${pgLit(table)} ORDER BY 1`,
  ],
  preview: (_db, schema, table, { limit = 100, offset = 0 } = {}) => [
    `SELECT * FROM ${pgId(schema)}.${pgId(table)} LIMIT ${int(limit, 1000)} OFFSET ${int(offset, 1e12)}`,
  ],
  activity: () => [
    `SELECT pid, usename AS "user", datname AS database, coalesce(host(client_addr), 'local') AS client, state, application_name AS application,
  extract(epoch FROM now() - coalesce(query_start, backend_start))::int AS seconds, wait_event_type AS waiting, left(query, 2000) AS query
FROM pg_stat_activity WHERE backend_type = 'client backend' AND pid <> pg_backend_pid() ORDER BY state = 'active' DESC, seconds DESC`,
  ],
  kill: (id, hard) => [`SELECT ${hard ? 'pg_terminate_backend' : 'pg_cancel_backend'}(${int(id, 2 ** 31)}) AS ok`],
  users: () => [
    `SELECT r.rolname AS name, r.rolcanlogin AS login, r.rolsuper AS superuser, r.rolcreatedb AS createdb, r.rolcreaterole AS createrole, r.rolreplication AS replication,
  r.rolconnlimit AS connlimit, r.rolvaliduntil AS valid_until, array_to_string(ARRAY(SELECT b.rolname FROM pg_auth_members m JOIN pg_roles b ON b.oid = m.roleid WHERE m.member = r.oid ORDER BY 1), ', ') AS member_of
FROM pg_roles r WHERE r.rolname !~ '^pg_' ORDER BY r.rolcanlogin DESC, 1`,
  ],
  grants: (_db, user) => PG_GRANTS(user),
  logInfo: () => [
    `SELECT current_setting('logging_collector') AS collector, current_setting('log_directory') AS dir, current_setting('data_directory', true) AS data`,
  ],
}

const MY: Queries = {
  overview: () => [
    'SELECT VERSION() AS version, @@port AS port, @@max_connections AS max_connections, CURRENT_USER() AS login, @@datadir AS datadir',
    "SHOW GLOBAL STATUS WHERE Variable_name IN ('Uptime', 'Threads_connected', 'Questions', 'Slow_queries')",
    'SELECT COALESCE(SUM(DATA_LENGTH + INDEX_LENGTH), 0) AS size FROM information_schema.TABLES',
  ],
  databases: () => [
    `SELECT s.SCHEMA_NAME AS name, COALESCE(SUM(t.DATA_LENGTH + t.INDEX_LENGTH), 0) AS size, COUNT(t.TABLE_NAME) AS tables,
  s.DEFAULT_CHARACTER_SET_NAME AS encoding, s.DEFAULT_COLLATION_NAME AS collation
FROM information_schema.SCHEMATA s LEFT JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = s.SCHEMA_NAME
GROUP BY s.SCHEMA_NAME, s.DEFAULT_CHARACTER_SET_NAME, s.DEFAULT_COLLATION_NAME ORDER BY 1`,
  ],
  tables: db => [
    `SELECT TABLE_SCHEMA AS \`schema\`, TABLE_NAME AS name, IF(TABLE_TYPE = 'VIEW', 'view', 'table') AS kind, TABLE_ROWS AS \`rows\`, DATA_LENGTH + INDEX_LENGTH AS size, ENGINE AS engine
FROM information_schema.TABLES WHERE TABLE_SCHEMA = ${myLit(db)} ORDER BY 2`,
  ],
  columns: (db, schema, table) => [
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE = 'YES' AS nullable, COLUMN_DEFAULT AS \`default\`, COLUMN_KEY = 'PRI' AS pk, EXTRA AS extra
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ${myLit(schema || db)} AND TABLE_NAME = ${myLit(table)} ORDER BY ORDINAL_POSITION`,
    `SELECT INDEX_NAME AS name, CONCAT(IF(NON_UNIQUE = 0, 'UNIQUE ', ''), 'INDEX (', GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR ', '), ')') AS definition
FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ${myLit(schema || db)} AND TABLE_NAME = ${myLit(table)} GROUP BY INDEX_NAME, NON_UNIQUE ORDER BY INDEX_NAME = 'PRIMARY' DESC, 1`,
  ],
  preview: (db, schema, table, { limit = 100, offset = 0 } = {}) => [
    `SELECT * FROM ${myId(schema || db)}.${myId(table)} LIMIT ${int(offset, 1e12)}, ${int(limit, 1000)}`,
  ],
  activity: () => [
    `SELECT ID AS pid, USER AS user, DB AS \`database\`, HOST AS client, COMMAND AS state, TIME AS seconds, STATE AS waiting, LEFT(INFO, 2000) AS query
FROM information_schema.PROCESSLIST WHERE ID <> CONNECTION_ID() ORDER BY COMMAND <> 'Sleep' DESC, TIME DESC`,
  ],
  kill: (id, hard) => [`KILL ${hard ? '' : 'QUERY '}${int(id, 2 ** 53)}`],
  users: () => [
    "SELECT User AS name, Host AS host, plugin AS plugin, IF(authentication_string = '' AND plugin IN ('mysql_native_password', ''), 'yes', 'no') AS no_password FROM mysql.user ORDER BY User = '', User, Host",
  ],
  grants: (_db, user, host = '%') => [`SHOW GRANTS FOR ${myLit(user)}@${myLit(host)}`],
  logInfo: () => ['SELECT @@log_error AS log_error, @@datadir AS datadir'],
}

export const queries = (engine: string): Queries => (engine === 'postgres' ? PG : MY)
