"""Catalog schema shared by the service, command line tools and isolated tests."""


def ensure_schema(db):
    if db.execute("pragma user_version").fetchone()[0] >= 4:
        return
    with db:
        db.execute("begin immediate")
        version = db.execute("pragma user_version").fetchone()[0]
        if version >= 4:
            return
        if version < 3:
            _create_catalog(db)
        db.execute("create table if not exists desktop_hash(path text primary key, size integer, mtime integer, digest text)")
        db.execute("pragma user_version=4")


def _create_catalog(db):
    db.execute("""create table if not exists records(
     id text primary key, kind text not null, character text not null,
     data text not null, created real not null, status text not null)""")
    db.execute("create index if not exists by_character on records(character,kind,created)")
    db.execute("create index if not exists queued_jobs on records(created) where kind='job' and status='queued'")
    db.execute("create table if not exists desktop_meta(kind text, id text, data text not null, primary key(kind,id))")
    db.execute("create table if not exists desktop_art(id text primary key, stamp text, payload text)")
    db.execute("create table if not exists downloaded_k2(name text primary key, profile text not null)")
    db.execute("create table if not exists catalog_revision(domain text primary key, version integer not null)")
    for table, prefix in (("records", ""), ("desktop_meta", "meta.")):
        for action, row in (("insert", "new"), ("update", "new"), ("delete", "old")):
            db.execute(f"""create trigger if not exists catalog_{table}_{action} after {action} on {table}
                begin insert into catalog_revision(domain, version) values ('{prefix}' || {row}.kind, 1)
                on conflict(domain) do update set version = version + 1; end""")
    db.execute("create table if not exists image_cleanup(root text, path text, primary key(root,path))")
    db.execute("create index if not exists by_kind_created on records(kind,created)")
    db.execute("create index if not exists active_jobs on records(created) where kind='job' and status in ('queued','running')")
    db.execute("create table if not exists catalog_identity(id integer primary key check(id=1), epoch text not null)")
    db.execute("insert or ignore into catalog_identity values(1,lower(hex(randomblob(16))))")
    db.execute("create table if not exists record_changes(seq integer primary key, id text not null,kind text not null,character text not null)")
    for action, row in (("insert", "new"), ("update", "new"), ("delete", "old")):
        prior_owner = "insert into record_changes(id,kind,character) select old.id,old.kind,old.character where old.id != new.id or old.kind != new.kind or old.character != new.character;" if action == "update" else ""
        db.execute(f"""create trigger if not exists changes_{action} after {action} on records begin
            {prior_owner}
            insert into record_changes(id,kind,character) values({row}.id,{row}.kind,{row}.character);
            delete from record_changes where seq <= (select max(seq) from record_changes) - 4096;
        end""")
