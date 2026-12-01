-- life: normalized archive schema. Applied idempotently on startup.
CREATE TABLE IF NOT EXISTS life_config (
    id      integer PRIMARY KEY CHECK (id = 1),
    meta    jsonb NOT NULL,
    periods jsonb NOT NULL,
    devices jsonb NOT NULL,
    places  jsonb NOT NULL,
    trips   jsonb NOT NULL,
    people  jsonb NOT NULL DEFAULT '[]'::jsonb,
    music   jsonb NOT NULL DEFAULT '[]'::jsonb,
    music_library jsonb NOT NULL DEFAULT '[]'::jsonb
);

ALTER TABLE life_config ADD COLUMN IF NOT EXISTS music jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE life_config ADD COLUMN IF NOT EXISTS music_library jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS life_days (
    date             date PRIMARY KEY,
    photo_count      integer NOT NULL DEFAULT 0,
    video_count      integer NOT NULL DEFAULT 0,
    city             text,
    country          text,
    country_key      text,
    place            text,
    place_kind       text,
    place_id         text,
    place_method     text,
    place_confidence double precision,
    lat              double precision,
    lon              double precision,
    device           text,
    spend            numeric(16,2) NOT NULL DEFAULT 0,
    income           numeric(16,2) NOT NULL DEFAULT 0,
    tx_count         integer NOT NULL DEFAULT 0,
    messages         integer NOT NULL DEFAULT 0,
    notes_count      integer NOT NULL DEFAULT 0,
    telegram         integer NOT NULL DEFAULT 0,
    videos           integer NOT NULL DEFAULT 0,
    thread_counts    jsonb NOT NULL DEFAULT '{}'::jsonb,
    distance_km      numeric(10,3) NOT NULL DEFAULT 0,
    workout_km       numeric(10,3) NOT NULL DEFAULT 0,
    walk_km          numeric(10,3) NOT NULL DEFAULT 0,
    hike_km          numeric(10,3) NOT NULL DEFAULT 0,
    run_km           numeric(10,3) NOT NULL DEFAULT 0,
    bike_km          numeric(10,3) NOT NULL DEFAULT 0,
    swim_km          numeric(10,3) NOT NULL DEFAULT 0,
    other_km         numeric(10,3) NOT NULL DEFAULT 0,
    workout_minutes  integer NOT NULL DEFAULT 0,
    workout_count    integer NOT NULL DEFAULT 0,
    balance          numeric(16,2),
    balance_kind     text,
    balance_asof     date,
    trip_id          text,
    trip_title       text,
    prov             text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS life_photos (
    id       text PRIMARY KEY,
    day      date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    t        text,
    w        integer,
    h        integer,
    lat      double precision,
    lon      double precision,
    city     text,
    favorite boolean NOT NULL DEFAULT false,
    video    boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS life_transactions (
    id       bigserial PRIMARY KEY,
    day      date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    t          text,
    amount     numeric(16,2) NOT NULL DEFAULT 0,
    amount_rub numeric(16,2) NOT NULL DEFAULT 0,
    currency   text,
    category text,
    payee    text,
    comment  text
);

CREATE TABLE IF NOT EXISTS life_messages (
    id        text PRIMARY KEY,
    seq       integer NOT NULL DEFAULT 0,
    platform  text,
    day       date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    sent_at   timestamptz,
    at_time   text,
    thread    text,
    person    text,
    direction text,
    body      text,
    source    text
);

CREATE TABLE IF NOT EXISTS life_books (
    id            text PRIMARY KEY,
    title         text NOT NULL,
    author        text,
    status        text,
    source        text,
    note          text,
    cover         text,
    dates         text[] NOT NULL DEFAULT '{}',
    created       timestamptz NOT NULL DEFAULT now(),
    progress      numeric(6,4) NOT NULL DEFAULT 0,
    finished      boolean NOT NULL DEFAULT false,
    date_finished text,
    last_opened   text,
    purchased     text,
    genre         text,
    description   text,
    cover_url     text,
    cover_file    text,
    year          integer,
    approx        boolean NOT NULL DEFAULT false,
    date_source   text,
    annotations   jsonb NOT NULL DEFAULT '[]'
);

ALTER TABLE life_books ADD COLUMN IF NOT EXISTS progress numeric(6,4) NOT NULL DEFAULT 0;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS finished boolean NOT NULL DEFAULT false;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS date_finished text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS last_opened text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS purchased text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS genre text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS cover_url text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS cover_file text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS year integer;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS approx boolean NOT NULL DEFAULT false;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS date_source text;
ALTER TABLE life_books ADD COLUMN IF NOT EXISTS annotations jsonb NOT NULL DEFAULT '[]';

CREATE INDEX IF NOT EXISTS life_books_dates_idx ON life_books USING GIN(dates);

CREATE TABLE IF NOT EXISTS life_workouts (
    id           text PRIMARY KEY,
    day          date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    started_at   timestamptz,
    ended_at     timestamptz,
    at_time      text,
    activity     text,
    name         text,
    distance_km  numeric(10,3) NOT NULL DEFAULT 0,
    duration_min integer NOT NULL DEFAULT 0,
    energy_kcal  numeric(10,1) NOT NULL DEFAULT 0,
    source       text
);

CREATE INDEX IF NOT EXISTS life_workouts_day_idx ON life_workouts(day);

CREATE TABLE IF NOT EXISTS life_videos (
    id        text PRIMARY KEY,
    day       date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    platform  text,
    at_time   text,
    title     text,
    body      text,
    url       text,
    thumbnail text,
    source    text
);

CREATE TABLE IF NOT EXISTS life_posts (
    id        text PRIMARY KEY,
    day       date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    kind      text,
    platform  text,
    published date,
    at_time   text,
    author    text,
    title     text,
    body      text,
    url       text,
    source    text,
    photos    text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS life_notes (
    id      text PRIMARY KEY,
    day     date NOT NULL REFERENCES life_days(date) ON DELETE CASCADE,
    created timestamptz NOT NULL,
    at_time text,
    title   text,
    body    text,
    tags    text[] NOT NULL DEFAULT '{}',
    source  text,
    folder  text,
    updated timestamptz
);

ALTER TABLE life_notes ADD COLUMN IF NOT EXISTS folder text;
ALTER TABLE life_notes ADD COLUMN IF NOT EXISTS updated timestamptz;

CREATE TABLE IF NOT EXISTS life_note_history (
    seq       bigserial PRIMARY KEY,
    note_id   text NOT NULL,
    edited_at timestamptz NOT NULL DEFAULT now(),
    title     text,
    body      text,
    folder    text,
    tags      text[] NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS life_note_history_note_idx
    ON life_note_history(note_id, edited_at);

ALTER TABLE life_messages ADD COLUMN IF NOT EXISTS seq integer NOT NULL DEFAULT 0;
ALTER TABLE life_messages ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS telegram integer NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS videos integer NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS thread_counts jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE life_config ADD COLUMN IF NOT EXISTS people jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS distance_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS workout_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS walk_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS hike_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS run_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS bike_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS swim_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS other_km numeric(10,3) NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS workout_minutes integer NOT NULL DEFAULT 0;
ALTER TABLE life_days ADD COLUMN IF NOT EXISTS workout_count integer NOT NULL DEFAULT 0;

ALTER TABLE life_transactions ADD COLUMN IF NOT EXISTS amount_rub numeric(16,2) NOT NULL DEFAULT 0;
ALTER TABLE life_posts ADD COLUMN IF NOT EXISTS photos text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS life_photos_day_idx ON life_photos(day);
CREATE INDEX IF NOT EXISTS life_transactions_day_idx ON life_transactions(day);
CREATE INDEX IF NOT EXISTS life_posts_day_idx ON life_posts(day);
CREATE INDEX IF NOT EXISTS life_messages_day_idx ON life_messages(day);
CREATE INDEX IF NOT EXISTS life_videos_day_idx ON life_videos(day);
CREATE INDEX IF NOT EXISTS life_notes_day_idx ON life_notes(day);
CREATE INDEX IF NOT EXISTS life_notes_created_idx ON life_notes(created);
