-- Runs once, on the first start of an empty `pg-data` volume (docker-entrypoint-initdb.d).
-- Constitution Principle I (data ownership): one database per service, owned only by that
-- service's role. No role can connect to another service's database.
-- Passwords come from the container environment (psql \getenv, PostgreSQL 15+), never from Git.

\set ON_ERROR_STOP on
\getenv user_db_password USER_DB_PASSWORD
\getenv conversation_db_password CONVERSATION_DB_PASSWORD

-- Nobody gets implicit rights on new databases or on the public schema.
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;

-- user-svc ---------------------------------------------------------------------------------
CREATE ROLE user_svc LOGIN PASSWORD :'user_db_password';
CREATE DATABASE user_db OWNER user_svc;
REVOKE ALL ON DATABASE user_db FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE user_db TO user_svc;

-- conversation-svc -------------------------------------------------------------------------
CREATE ROLE conversation_svc LOGIN PASSWORD :'conversation_db_password';
CREATE DATABASE conversation_db OWNER conversation_svc;
REVOKE ALL ON DATABASE conversation_db FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE conversation_db TO conversation_svc;

-- Each service creates its own tables in its own database's `public` schema.
\connect user_db
ALTER SCHEMA public OWNER TO user_svc;
\connect conversation_db
ALTER SCHEMA public OWNER TO conversation_svc;
-- Learner memory (feature 016, ADR-0022). Only a superuser can create it; on a volume made before
-- this line run it once by hand (docs/adr/0022-learner-memory-and-vector-search.md).
CREATE EXTENSION IF NOT EXISTS vector;
