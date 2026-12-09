ALTER TABLE "public"."users"
ADD COLUMN "login_id" VARCHAR(10);

CREATE FUNCTION "public"."generate_user_login_id"()
RETURNS VARCHAR(10)
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $function$
DECLARE
    generated_id VARCHAR(10);
    random_bytes BYTEA;
    random_value BIGINT;
BEGIN
    PERFORM pg_advisory_xact_lock(
        hashtextextended('apex.users.login_id', 0)
    );

    LOOP
        random_bytes := DECODE(
            SUBSTR(
                REPLACE(gen_random_uuid()::text, '-', ''),
                1,
                10
            ),
            'hex'
        );
        random_value :=
            GET_BYTE(random_bytes, 0)::bigint * 4294967296::bigint +
            GET_BYTE(random_bytes, 1)::bigint * 16777216::bigint +
            GET_BYTE(random_bytes, 2)::bigint * 65536::bigint +
            GET_BYTE(random_bytes, 3)::bigint * 256::bigint +
            GET_BYTE(random_bytes, 4)::bigint;
        generated_id := LPAD(
            (random_value % 10000000000::bigint)::text,
            10,
            '0'
        );

        IF NOT EXISTS (
            SELECT 1
            FROM "public"."users"
            WHERE "login_id" = generated_id
        ) THEN
            RETURN generated_id;
        END IF;
    END LOOP;
END;
$function$;

DO $migration$
DECLARE
    existing_user RECORD;
BEGIN
    FOR existing_user IN
        SELECT "id"
        FROM "public"."users"
        ORDER BY "created_at", "id"
    LOOP
        UPDATE "public"."users"
        SET "login_id" = "public"."generate_user_login_id"()
        WHERE "id" = existing_user."id";
    END LOOP;
END;
$migration$;

ALTER TABLE "public"."users"
ALTER COLUMN "login_id"
SET DEFAULT "public"."generate_user_login_id"();

ALTER TABLE "public"."users"
ALTER COLUMN "login_id" SET NOT NULL;

CREATE UNIQUE INDEX "users_login_id_key"
ON "public"."users"("login_id");

ALTER TYPE "security_event_type"
ADD VALUE 'user_id_reminder_requested';

CREATE INDEX "security_events_ip_address_event_type_created_at_idx"
ON "public"."security_events"("ip_address", "event_type", "created_at");
