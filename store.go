package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed schema.sql
var schemaSQL string

type Store struct {
	pool *pgxpool.Pool
}

func OpenStore(ctx context.Context, url string) (*Store, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	cfg.MaxConns = 5
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}
	if _, err := pool.Exec(ctx, schemaSQL); err != nil {
		pool.Close()
		return nil, fmt.Errorf("apply schema: %w", err)
	}
	return &Store{pool: pool}, nil
}

func (s *Store) UpsertPosts(ctx context.Context, posts []Post) (int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	n := 0
	for _, p := range posts {
		if p.ID == "" || p.Date == "" {
			continue
		}
		if _, err := tx.Exec(ctx, `INSERT INTO life_days(date) VALUES($1) ON CONFLICT DO NOTHING`, p.Date); err != nil {
			return n, err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO life_posts (id, day, kind, platform, chat, published, at_time, author, title, body, url, source, photos)
			VALUES ($1,$2,$3,$4,$5,$2,$6,$7,$8,$9,$10,$11,$12)
			ON CONFLICT (id) DO UPDATE SET
				day = EXCLUDED.day, kind = EXCLUDED.kind, platform = EXCLUDED.platform,
				chat = EXCLUDED.chat, published = EXCLUDED.published, at_time = EXCLUDED.at_time,
				author = EXCLUDED.author, title = EXCLUDED.title, body = EXCLUDED.body,
				url = EXCLUDED.url, source = EXCLUDED.source, photos = EXCLUDED.photos`,
			p.ID, p.Date, p.Kind, p.Platform, p.Chat, p.Time, p.Author, p.Title, p.Text, p.URL, p.Source, p.Photos); err != nil {
			return n, err
		}
		n++
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return n, nil
}

func (s *Store) Close() { s.pool.Close() }

func countryKey(country string) string {
	switch country {
	case "Россия", "Russian Federation":
		return "RU"
	case "Испания", "Spain":
		return "ES"
	case "Франция", "France":
		return "FR"
	case "Германия", "Germany":
		return "DE"
	case "Финляндия", "Finland":
		return "FI"
	case "Сербия", "Serbia":
		return "RS"
	case "Чехия", "Czech Republic", "Czechia":
		return "CZ"
	case "Нидерланды", "Netherlands":
		return "NL"
	}
	return ""
}

func parseDate(s string) (time.Time, error) {
	return time.Parse("2006-01-02", s)
}

func datePtr(s string) (*time.Time, error) {
	if s == "" {
		return nil, nil
	}
	t, err := parseDate(s)
	if err != nil {
		return nil, err
	}
	return &t, nil
}

func noteTime(s string) time.Time {
	for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05Z"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t.UTC()
		}
	}
	return time.Unix(0, 0).UTC()
}

func (s *Store) Import(ctx context.Context, ds *Dataset) (map[string]int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	type savedNote struct {
		Day string
		N   Note
	}
	saved := []savedNote{}
	urows, err := tx.Query(ctx, `
		SELECT id, to_char(day,'YYYY-MM-DD'), created, coalesce(at_time,''),
		       coalesce(title,''), coalesce(body,''), tags, coalesce(source,''),
		       coalesce(folder,''), coalesce(updated, created)
		FROM life_notes WHERE source='user'`)
	if err != nil {
		return nil, err
	}
	for urows.Next() {
		var sn savedNote
		var created, updated time.Time
		if err := urows.Scan(&sn.N.ID, &sn.Day, &created, &sn.N.Time, &sn.N.Title, &sn.N.Text, &sn.N.Tags, &sn.N.Source, &sn.N.Folder, &updated); err != nil {
			urows.Close()
			return nil, err
		}
		sn.N.Created = created.UTC().Format(time.RFC3339)
		sn.N.Updated = updated.UTC().Format(time.RFC3339)
		saved = append(saved, sn)
	}
	urows.Close()

	type savedBook struct {
		ID, Title, Author, Status, Note, Cover string
		Dates                                  []string
	}
	savedBooks := []savedBook{}
	brows, err := tx.Query(ctx, `
		SELECT id, title, coalesce(author,''), coalesce(status,''), coalesce(note,''), coalesce(cover,''), dates
		FROM life_books WHERE source='user'`)
	if err != nil {
		return nil, err
	}
	for brows.Next() {
		var b savedBook
		if err := brows.Scan(&b.ID, &b.Title, &b.Author, &b.Status, &b.Note, &b.Cover, &b.Dates); err != nil {
			brows.Close()
			return nil, err
		}
		savedBooks = append(savedBooks, b)
	}
	brows.Close()

	type savedPlace struct {
		Day, Place, Kind, ID, City, Country, Key string
		Lat, Lon                                 *float64
	}
	savedPlaces := []savedPlace{}
	prows0, err := tx.Query(ctx, `
		SELECT to_char("date",'YYYY-MM-DD'), coalesce(place,''), coalesce(place_kind,''),
		       coalesce(place_id,''), coalesce(city,''), coalesce(country,''), coalesce(country_key,''),
		       lat, lon
		FROM life_days WHERE place_method='manual'`)
	if err != nil {
		return nil, err
	}
	for prows0.Next() {
		var sp savedPlace
		if err := prows0.Scan(&sp.Day, &sp.Place, &sp.Kind, &sp.ID, &sp.City, &sp.Country, &sp.Key, &sp.Lat, &sp.Lon); err != nil {
			prows0.Close()
			return nil, err
		}
		savedPlaces = append(savedPlaces, sp)
	}
	prows0.Close()

	if _, err := tx.Exec(ctx, `TRUNCATE life_photos, life_transactions, life_notes, life_messages, life_posts, life_videos, life_books, life_workouts, life_days, life_config RESTART IDENTITY CASCADE`); err != nil {
		return nil, err
	}

	meta, _ := json.Marshal(ds.Meta)
	periods, _ := json.Marshal(ds.Periods)
	devices, _ := json.Marshal(ds.Devices)
	places, _ := json.Marshal(ds.Places)
	trips, _ := json.Marshal(ds.Trips)
	people, _ := json.Marshal(ds.People)
	music, _ := json.Marshal(ds.Music)
	if len(music) == 0 {
		music = []byte("[]")
	}
	musicLibrary, _ := json.Marshal(ds.MusicLibrary)
	if len(musicLibrary) == 0 {
		musicLibrary = []byte("[]")
	}
	media, _ := json.Marshal(ds.Media)
	if len(media) == 0 {
		media = []byte("[]")
	}
	events, _ := json.Marshal(ds.Events)
	if len(events) == 0 {
		events = []byte("[]")
	}
	lyrics, _ := json.Marshal(ds.Lyrics)
	if len(lyrics) == 0 {
		lyrics = []byte("[]")
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO life_config (id, meta, periods, devices, places, trips, people, music, music_library, media, events, lyrics) VALUES (1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
		meta, periods, devices, places, trips, people, music, musicLibrary, media, events, lyrics); err != nil {
		return nil, err
	}

	dayRows := make([][]any, 0, len(ds.Days))
	for _, d := range ds.Days {
		day, err := parseDate(d.Date)
		if err != nil {
			return nil, fmt.Errorf("bad day %q: %w", d.Date, err)
		}
		asof, err := datePtr(d.BalanceAsOf)
		if err != nil {
			return nil, err
		}
		prov := d.Prov
		if prov == nil {
			prov = []string{}
		}
		threadCounts, _ := json.Marshal(d.ThreadCounts)
		if d.ThreadCounts == nil {
			threadCounts = []byte("{}")
		}
		dayRows = append(dayRows, []any{
			day, d.PhotoCount, d.VideoCount, d.City, d.Country, d.CountryKey,
			d.Place, d.PlaceKind, d.PlaceID, d.PlaceMethod, d.PlaceConf,
			d.Lat, d.Lon, d.Device, d.Spend, d.Income, d.TxCount, d.Messages,
			d.Notes, d.Telegram, d.Videos, threadCounts,
			d.DistanceKm, d.WorkoutKm, d.WalkKm, d.HikeKm, d.RunKm,
			d.BikeKm, d.SwimKm, d.OtherKm, d.WorkoutMin, d.WorkoutCount,
			d.Balance, d.BalanceKind, asof, d.TripID, d.TripTitle, prov,
		})
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_days"}, []string{
		"date", "photo_count", "video_count", "city", "country", "country_key",
		"place", "place_kind", "place_id", "place_method", "place_confidence",
		"lat", "lon", "device", "spend", "income", "tx_count", "messages",
		"notes_count", "telegram", "videos", "thread_counts",
		"distance_km", "workout_km", "walk_km", "hike_km", "run_km",
		"bike_km", "swim_km", "other_km", "workout_minutes", "workout_count",
		"balance", "balance_kind", "balance_asof", "trip_id", "trip_title", "prov",
	}, pgx.CopyFromRows(dayRows)); err != nil {
		return nil, err
	}

	photoRows := make([][]any, 0)
	for _, d := range ds.Days {
		day, _ := parseDate(d.Date)
		for _, p := range d.Photos {
			photoRows = append(photoRows, []any{
				p.ID, day, p.T, p.W, p.H, p.Lat, p.Lon, p.City, p.Favorite, p.Video,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_photos"}, []string{
		"id", "day", "t", "w", "h", "lat", "lon", "city", "favorite", "video",
	}, pgx.CopyFromRows(photoRows)); err != nil {
		return nil, err
	}

	txRows := make([][]any, 0)
	for _, d := range ds.Days {
		day, _ := parseDate(d.Date)
		for _, t := range d.Transactions {
			txRows = append(txRows, []any{
				day, t.T, t.Amount, t.AmountRub, t.Currency, t.Category, t.Payee, t.Comment,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_transactions"}, []string{
		"day", "t", "amount", "amount_rub", "currency", "category", "payee", "comment",
	}, pgx.CopyFromRows(txRows)); err != nil {
		return nil, err
	}

	noteRows := make([][]any, 0)
	for _, d := range ds.Days {
		day, _ := parseDate(d.Date)
		for _, n := range d.NoteItems {
			tags := n.Tags
			if tags == nil {
				tags = []string{}
			}
			updated := noteTime(n.Updated)
			if updated.Unix() <= 0 {
				updated = noteTime(n.Created)
			}
			noteRows = append(noteRows, []any{
				n.ID, day, noteTime(n.Created), n.Time, n.Title, n.Text, tags, n.Source, n.Folder, updated,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_notes"}, []string{
		"id", "day", "created", "at_time", "title", "body", "tags", "source", "folder", "updated",
	}, pgx.CopyFromRows(noteRows)); err != nil {
		return nil, err
	}

	msgRows := make([][]any, 0)
	for _, d := range ds.Days {
		day, _ := parseDate(d.Date)
		for _, m := range d.MessageItems {
			msgRows = append(msgRows, []any{
				m.ID, m.Seq, m.Platform, day, noteTime(m.SentAt), m.Time, m.Thread, m.Person, m.Direction, m.Text, m.Source,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_messages"}, []string{
		"id", "seq", "platform", "day", "sent_at", "at_time", "thread", "person", "direction", "body", "source",
	}, pgx.CopyFromRows(msgRows)); err != nil {
		return nil, err
	}

	postRows := make([][]any, 0)
	for _, d := range ds.Days {
		day, _ := parseDate(d.Date)
		for _, p := range d.PostItems {
			postRows = append(postRows, []any{
				p.ID, day, p.Kind, p.Platform, p.Chat, day, p.Time, p.Author, p.Title, p.Text, p.URL, p.Source, p.Photos,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_posts"}, []string{
		"id", "day", "kind", "platform", "chat", "published", "at_time", "author", "title", "body", "url", "source", "photos",
	}, pgx.CopyFromRows(postRows)); err != nil {
		return nil, err
	}

	videoRows := make([][]any, 0)
	for _, d := range ds.Days {
		day, _ := parseDate(d.Date)
		for _, v := range d.VideoItems {
			videoRows = append(videoRows, []any{
				v.ID, day, v.Platform, v.Time, v.Title, v.Text, v.URL, v.Thumbnail, v.Source,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_videos"}, []string{
		"id", "day", "platform", "at_time", "title", "body", "url", "thumbnail", "source",
	}, pgx.CopyFromRows(videoRows)); err != nil {
		return nil, err
	}

	bookRows := make([][]any, 0, len(ds.Books))
	for _, b := range ds.Books {
		dates := b.Dates
		if dates == nil {
			dates = []string{}
		}
		ann := b.Annotations
		if ann == nil {
			ann = []BookAnnotation{}
		}
		annJSON, _ := json.Marshal(ann)
		bookRows = append(bookRows, []any{
			b.ID, b.Title, b.Author, b.Status, b.Source, b.Note, b.Cover, dates, noteTime(b.Created),
			b.Progress, b.Finished, b.DateFinished, b.LastOpened, b.Purchased, b.Genre,
			b.Description, b.CoverURL, b.CoverFile, b.Year, b.Approx, b.DateSource, annJSON,
		})
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_books"}, []string{
		"id", "title", "author", "status", "source", "note", "cover", "dates", "created",
		"progress", "finished", "date_finished", "last_opened", "purchased", "genre",
		"description", "cover_url", "cover_file", "year", "approx", "date_source", "annotations",
	}, pgx.CopyFromRows(bookRows)); err != nil {
		return nil, err
	}
	// Preserve books added in the UI.
	for _, b := range savedBooks {
		if _, err := tx.Exec(ctx, `
			INSERT INTO life_books (id, title, author, status, source, note, cover, dates)
			VALUES ($1,$2,$3,$4,'user',$5,$6,$7)
			ON CONFLICT (id) DO UPDATE SET
				title=EXCLUDED.title, author=EXCLUDED.author, status=EXCLUDED.status,
				note=EXCLUDED.note, cover=EXCLUDED.cover, dates=EXCLUDED.dates,
				source='user'`,
			b.ID, b.Title, b.Author, b.Status, b.Note, b.Cover, b.Dates); err != nil {
			return nil, err
		}
	}

	workoutRows := make([][]any, 0, len(ds.Workouts))
	for _, w := range ds.Workouts {
		day, _ := parseDate(w.Date)
		workoutRows = append(workoutRows, []any{
			w.ID, day, noteTime(w.Start), noteTime(w.End), w.Time, w.Type, w.Name,
			w.DistanceKm, w.DurationMin, w.EnergyKcal, w.Source,
		})
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_workouts"}, []string{
		"id", "day", "started_at", "ended_at", "at_time", "activity", "name",
		"distance_km", "duration_min", "energy_kcal", "source",
	}, pgx.CopyFromRows(workoutRows)); err != nil {
		return nil, err
	}

	// Re-apply notes created in the UI, which are not part of the JSON import.
	for _, sn := range saved {
		if _, err := tx.Exec(ctx, `INSERT INTO life_days ("date") VALUES ($1) ON CONFLICT ("date") DO NOTHING`, sn.Day); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO life_notes (id, day, created, at_time, title, body, tags, source, folder, updated)
			VALUES ($1,$2,$3,$4,$5,$6,$7,'user',$8,$9)
			ON CONFLICT (id) DO UPDATE SET
				at_time=EXCLUDED.at_time, title=EXCLUDED.title, body=EXCLUDED.body,
				tags=EXCLUDED.tags, folder=EXCLUDED.folder, updated=EXCLUDED.updated,
				source='user'`,
			sn.N.ID, sn.Day, noteTime(sn.N.Created), sn.N.Time, sn.N.Title, sn.N.Text, sn.N.Tags, sn.N.Folder, noteTime(sn.N.Updated)); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `UPDATE life_days SET notes_count=(SELECT count(*) FROM life_notes WHERE day=$1) WHERE "date"=$1`, sn.Day); err != nil {
			return nil, err
		}
	}

	for _, sp := range savedPlaces {
		if _, err := tx.Exec(ctx, `INSERT INTO life_days ("date") VALUES ($1) ON CONFLICT ("date") DO NOTHING`, sp.Day); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE life_days SET place=$2, place_kind=$3, place_id=$4, city=$5,
				country=$6, country_key=$7, lat=$8, lon=$9,
				place_method='manual', place_confidence=1,
				prov=array_append(prov,'manual')
			WHERE "date"=$1`,
			sp.Day, sp.Place, sp.Kind, sp.ID, sp.City, sp.Country, sp.Key, sp.Lat, sp.Lon); err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return map[string]int{
		"days": len(ds.Days), "photos": len(photoRows), "transactions": len(txRows),
		"notes": len(noteRows), "messages": len(msgRows), "posts": len(postRows), "videos": len(videoRows),
		"people": len(ds.People), "books": len(bookRows) + len(savedBooks),
		"music": len(ds.Music), "music_library": len(ds.MusicLibrary),
		"events":   len(ds.Events),
		"workouts": len(workoutRows),
	}, nil
}

func (s *Store) Load(ctx context.Context) (*Dataset, error) {
	var metaJSON, periodsJSON, devicesJSON, placesJSON, tripsJSON, peopleJSON, musicJSON, musicLibraryJSON, mediaJSON, eventsJSON, lyricsJSON []byte
	err := s.pool.QueryRow(ctx,
		`SELECT meta, periods, devices, places, trips, people, music, music_library, media, events, lyrics FROM life_config WHERE id=1`).
		Scan(&metaJSON, &periodsJSON, &devicesJSON, &placesJSON, &tripsJSON, &peopleJSON, &musicJSON, &musicLibraryJSON, &mediaJSON, &eventsJSON, &lyricsJSON)
	if err != nil {
		return nil, err
	}
	var ds Dataset
	if err := json.Unmarshal(metaJSON, &ds.Meta); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(periodsJSON, &ds.Periods); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(devicesJSON, &ds.Devices); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(placesJSON, &ds.Places); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(tripsJSON, &ds.Trips); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(peopleJSON, &ds.People); err != nil {
		return nil, err
	}
	if len(musicJSON) > 0 {
		if err := json.Unmarshal(musicJSON, &ds.Music); err != nil {
			return nil, err
		}
	}
	if len(musicLibraryJSON) > 0 {
		if err := json.Unmarshal(musicLibraryJSON, &ds.MusicLibrary); err != nil {
			return nil, err
		}
	}
	if len(mediaJSON) > 0 {
		if err := json.Unmarshal(mediaJSON, &ds.Media); err != nil {
			return nil, err
		}
	}
	if len(eventsJSON) > 0 {
		if err := json.Unmarshal(eventsJSON, &ds.Events); err != nil {
			return nil, err
		}
	}
	if len(lyricsJSON) > 0 {
		if err := json.Unmarshal(lyricsJSON, &ds.Lyrics); err != nil {
			return nil, err
		}
	}
	bookRows, err := s.pool.Query(ctx, `
		SELECT id, title, coalesce(author,''), coalesce(status,''), coalesce(source,''),
		       coalesce(note,''), coalesce(cover,''), dates,
		       to_char(created,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
		       coalesce(progress,0), coalesce(finished,false), coalesce(date_finished,''),
		       coalesce(last_opened,''), coalesce(purchased,''), coalesce(genre,''),
		       coalesce(description,''), coalesce(cover_url,''), coalesce(cover_file,''),
		       coalesce(year,0), coalesce(approx,false),
		       coalesce(date_source,''), coalesce(annotations,'[]'::jsonb)
		FROM life_books ORDER BY created, title`)
	if err != nil {
		return nil, err
	}
	for bookRows.Next() {
		var b Book
		var annJSON []byte
		if err := bookRows.Scan(&b.ID, &b.Title, &b.Author, &b.Status, &b.Source, &b.Note, &b.Cover, &b.Dates, &b.Created,
			&b.Progress, &b.Finished, &b.DateFinished, &b.LastOpened, &b.Purchased, &b.Genre,
			&b.Description, &b.CoverURL, &b.CoverFile, &b.Year, &b.Approx, &b.DateSource, &annJSON); err != nil {
			bookRows.Close()
			return nil, err
		}
		if len(annJSON) > 0 {
			_ = json.Unmarshal(annJSON, &b.Annotations)
		}
		ds.Books = append(ds.Books, b)
	}
	if err := bookRows.Err(); err != nil {
		return nil, err
	}
	bookRows.Close()

	rows, err := s.pool.Query(ctx, `
		SELECT to_char("date",'YYYY-MM-DD'), photo_count, video_count,
		       coalesce(city,''), coalesce(country,''), coalesce(country_key,''),
		       coalesce(place,''), coalesce(place_kind,''), coalesce(place_id,''),
		       coalesce(place_method,''), place_confidence, lat, lon, coalesce(device,''),
		       spend::float8, income::float8, tx_count, messages, notes_count, telegram, videos, thread_counts,
		       distance_km::float8, workout_km::float8, walk_km::float8, hike_km::float8,
		       run_km::float8, bike_km::float8, swim_km::float8, other_km::float8,
		       workout_minutes, workout_count,
		       balance::float8, coalesce(balance_kind,''), to_char(balance_asof,'YYYY-MM-DD'),
		       coalesce(trip_id,''), coalesce(trip_title,''), prov
		FROM life_days ORDER BY "date"`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var d Day
		var asof *string
		var threadCountsJSON []byte
		if err := rows.Scan(
			&d.Date, &d.PhotoCount, &d.VideoCount,
			&d.City, &d.Country, &d.CountryKey,
			&d.Place, &d.PlaceKind, &d.PlaceID,
			&d.PlaceMethod, &d.PlaceConf, &d.Lat, &d.Lon, &d.Device,
			&d.Spend, &d.Income, &d.TxCount, &d.Messages, &d.Notes, &d.Telegram, &d.Videos, &threadCountsJSON,
			&d.DistanceKm, &d.WorkoutKm, &d.WalkKm, &d.HikeKm, &d.RunKm,
			&d.BikeKm, &d.SwimKm, &d.OtherKm, &d.WorkoutMin, &d.WorkoutCount,
			&d.Balance, &d.BalanceKind, &asof, &d.TripID, &d.TripTitle, &d.Prov,
		); err != nil {
			rows.Close()
			return nil, err
		}
		if asof != nil {
			d.BalanceAsOf = *asof
		}
		_ = json.Unmarshal(threadCountsJSON, &d.ThreadCounts)
		ds.Days = append(ds.Days, d)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()

	byDate := make(map[string]*Day, len(ds.Days))
	for i := range ds.Days {
		byDate[ds.Days[i].Date] = &ds.Days[i]
	}

	prows, err := s.pool.Query(ctx, `
		SELECT id, to_char(day,'YYYY-MM-DD'), coalesce(t,''), coalesce(w,0), coalesce(h,0),
		       lat, lon, coalesce(city,''), favorite, video
		FROM life_photos`)
	if err != nil {
		return nil, err
	}
	for prows.Next() {
		var p Photo
		var day string
		if err := prows.Scan(&p.ID, &day, &p.T, &p.W, &p.H, &p.Lat, &p.Lon, &p.City, &p.Favorite, &p.Video); err != nil {
			prows.Close()
			return nil, err
		}
		if d := byDate[day]; d != nil {
			d.Photos = append(d.Photos, p)
		}
	}
	if err := prows.Err(); err != nil {
		return nil, err
	}
	prows.Close()

	trows, err := s.pool.Query(ctx, `
		SELECT to_char(day,'YYYY-MM-DD'), coalesce(t,''), amount::float8, amount_rub::float8,
		       coalesce(currency,''), coalesce(category,''), coalesce(payee,''), coalesce(comment,'')
		FROM life_transactions`)
	if err != nil {
		return nil, err
	}
	for trows.Next() {
		var t Transaction
		var day string
		if err := trows.Scan(&day, &t.T, &t.Amount, &t.AmountRub, &t.Currency, &t.Category, &t.Payee, &t.Comment); err != nil {
			trows.Close()
			return nil, err
		}
		if d := byDate[day]; d != nil {
			d.Transactions = append(d.Transactions, t)
		}
	}
	if err := trows.Err(); err != nil {
		return nil, err
	}
	trows.Close()

	nrows, err := s.pool.Query(ctx, `
		SELECT id, to_char(day,'YYYY-MM-DD'), created, coalesce(at_time,''),
		       coalesce(title,''), coalesce(body,''), tags, coalesce(source,''),
		       coalesce(folder,''), coalesce(updated, created)
		FROM life_notes ORDER BY created`)
	if err != nil {
		return nil, err
	}
	for nrows.Next() {
		var n Note
		var day string
		var created, updated time.Time
		if err := nrows.Scan(&n.ID, &day, &created, &n.Time, &n.Title, &n.Text, &n.Tags, &n.Source, &n.Folder, &updated); err != nil {
			nrows.Close()
			return nil, err
		}
		n.Created = created.UTC().Format(time.RFC3339)
		n.Updated = updated.UTC().Format(time.RFC3339)
		if d := byDate[day]; d != nil {
			d.NoteItems = append(d.NoteItems, n)
		}
	}
	if err := nrows.Err(); err != nil {
		return nil, err
	}
	nrows.Close()

	mrows, err := s.pool.Query(ctx, `
		SELECT id, seq, coalesce(platform,'vk'), to_char(day,'YYYY-MM-DD'), sent_at, coalesce(at_time,''),
		       coalesce(thread,''), coalesce(person,''), coalesce(direction,''),
		       coalesce(body,''), coalesce(source,'')
		FROM (
			SELECT *, row_number() OVER (
				PARTITION BY day, thread, coalesce(platform,'vk')
				ORDER BY sent_at DESC, seq DESC
			) AS rn
			FROM life_messages
		) x WHERE rn <= 1
		ORDER BY day, sent_at, seq`)
	if err != nil {
		return nil, err
	}
	for mrows.Next() {
		var m Message
		var day string
		var sent time.Time
		if err := mrows.Scan(&m.ID, &m.Seq, &m.Platform, &day, &sent, &m.Time, &m.Thread, &m.Person, &m.Direction, &m.Text, &m.Source); err != nil {
			mrows.Close()
			return nil, err
		}
		m.SentAt = sent.UTC().Format(time.RFC3339)
		m.Date = day
		if d := byDate[day]; d != nil {
			d.MessageItems = append(d.MessageItems, m)
		}
	}
	if err := mrows.Err(); err != nil {
		return nil, err
	}
	mrows.Close()

	postRowsQ, err := s.pool.Query(ctx, `
		SELECT id, to_char(published,'YYYY-MM-DD'), coalesce(kind,''), coalesce(platform,''), coalesce(chat,''),
		       coalesce(at_time,''), coalesce(author,''), coalesce(title,''), coalesce(body,''),
		       coalesce(url,''), coalesce(source,''), coalesce(photos,'{}')
		FROM life_posts ORDER BY published`)
	if err != nil {
		return nil, err
	}
	for postRowsQ.Next() {
		var p Post
		var day string
		if err := postRowsQ.Scan(&p.ID, &day, &p.Kind, &p.Platform, &p.Chat, &p.Time, &p.Author, &p.Title, &p.Text, &p.URL, &p.Source, &p.Photos); err != nil {
			postRowsQ.Close()
			return nil, err
		}
		p.Date = day
		if d := byDate[day]; d != nil {
			d.PostItems = append(d.PostItems, p)
			d.Posts = len(d.PostItems)
		}
	}
	if err := postRowsQ.Err(); err != nil {
		return nil, err
	}
	postRowsQ.Close()

	vrows, err := s.pool.Query(ctx, `
		SELECT id, to_char(day,'YYYY-MM-DD'), coalesce(platform,'youtube'), coalesce(at_time,''),
		       coalesce(title,''), coalesce(body,''), coalesce(url,''), coalesce(thumbnail,''), coalesce(source,'')
		FROM life_videos ORDER BY day`)
	if err != nil {
		return nil, err
	}
	for vrows.Next() {
		var v Video
		var day string
		if err := vrows.Scan(&v.ID, &day, &v.Platform, &v.Time, &v.Title, &v.Text, &v.URL, &v.Thumbnail, &v.Source); err != nil {
			vrows.Close()
			return nil, err
		}
		v.Date = day
		if d := byDate[day]; d != nil {
			d.VideoItems = append(d.VideoItems, v)
		}
	}
	if err := vrows.Err(); err != nil {
		return nil, err
	}
	vrows.Close()

	wrows, err := s.pool.Query(ctx, `
		SELECT id, to_char(day,'YYYY-MM-DD'), coalesce(at_time,''), coalesce(activity,''),
		       coalesce(name,''), distance_km::float8, duration_min, energy_kcal::float8,
		       coalesce(source,''), started_at, ended_at
		FROM life_workouts ORDER BY started_at`)
	if err != nil {
		return nil, err
	}
	for wrows.Next() {
		var w Workout
		var started, ended time.Time
		if err := wrows.Scan(&w.ID, &w.Date, &w.Time, &w.Type, &w.Name,
			&w.DistanceKm, &w.DurationMin, &w.EnergyKcal, &w.Source, &started, &ended); err != nil {
			wrows.Close()
			return nil, err
		}
		w.Start = started.UTC().Format(time.RFC3339)
		w.End = ended.UTC().Format(time.RFC3339)
		ds.Workouts = append(ds.Workouts, w)
		if d := byDate[w.Date]; d != nil {
			d.WorkoutItems = append(d.WorkoutItems, w)
		}
	}
	if err := wrows.Err(); err != nil {
		return nil, err
	}
	wrows.Close()

	for _, b := range ds.Books {
		for _, day := range b.Dates {
			if d := byDate[day]; d != nil {
				d.Books++
				d.BookItems = append(d.BookItems, BookRef{ID: b.ID, Title: b.Title, Author: b.Author})
			}
		}
	}
	applyFavoriteDefaults(&ds)
	favorites, err := s.loadFavorites(ctx)
	if err != nil {
		return nil, err
	}
	applyFavorites(&ds, favorites)
	ds.normalizeMusic()
	ds.ByDate = byDate
	ds.attachMedia()
	ds.attachEvents()
	ds.Meta.Days = len(ds.Days)
	ds.Meta.BooksTotal = len(ds.Books)
	ds.Meta.WorkoutsTotal = len(ds.Workouts)
	ds.Meta.LyricsTotal = len(ds.Lyrics)
	return &ds, nil
}

// SaveNote inserts or updates a user-created note and keeps the day counter in sync.
func (s *Store) loadFavorites(ctx context.Context) (map[string]bool, error) {
	rows, err := s.pool.Query(ctx, `SELECT kind, id, favorite FROM life_favorites`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]bool{}
	for rows.Next() {
		var kind, id string
		var favorite bool
		if err := rows.Scan(&kind, &id, &favorite); err != nil {
			return nil, err
		}
		out[favoriteKey(kind, id)] = favorite
	}
	return out, rows.Err()
}

func (s *Store) SaveFavorite(ctx context.Context, kind, id string, favorite bool) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO life_favorites (kind, id, favorite, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (kind, id) DO UPDATE SET favorite = EXCLUDED.favorite, updated_at = now()`,
		kind, id, favorite)
	return err
}

func (s *Store) SaveBook(ctx context.Context, b Book) error {
	dates := b.Dates
	if dates == nil {
		dates = []string{}
	}
	ann := b.Annotations
	if ann == nil {
		ann = []BookAnnotation{}
	}
	annJSON, _ := json.Marshal(ann)
	_, err := s.pool.Exec(ctx, `
		INSERT INTO life_books (id, title, author, status, source, note, cover, dates,
		                        progress, finished, date_finished, last_opened, purchased,
		                        genre, description, cover_url, cover_file, year, approx, date_source, annotations)
		VALUES ($1,$2,$3,$4,'user',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
		b.ID, b.Title, b.Author, b.Status, b.Note, b.Cover, dates,
		b.Progress, b.Finished, b.DateFinished, b.LastOpened, b.Purchased,
		b.Genre, b.Description, b.CoverURL, b.CoverFile, b.Year, b.Approx, b.DateSource, annJSON)
	return err
}

func (s *Store) SaveNote(ctx context.Context, n Note) error {
	day := n.Created
	if len(day) >= 10 {
		day = day[:10]
	}
	tags := n.Tags
	if tags == nil {
		tags = []string{}
	}
	updated := time.Now().UTC()
	if t := noteTime(n.Updated); t.Unix() > 0 {
		updated = t
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var old Note
	var oldDay string
	var oldTitle, oldBody, oldFolder string
	var oldTags []string
	err = tx.QueryRow(ctx, `
		SELECT to_char(day,'YYYY-MM-DD'), coalesce(title,''), coalesce(body,''),
		       coalesce(folder,''), tags
		FROM life_notes WHERE id=$1 FOR UPDATE`, n.ID).
		Scan(&oldDay, &oldTitle, &oldBody, &oldFolder, &oldTags)
	exists := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if exists {
		old.ID, old.Title, old.Text, old.Folder, old.Tags = n.ID, oldTitle, oldBody, oldFolder, oldTags
		if _, err := tx.Exec(ctx, `
			INSERT INTO life_note_history (note_id, edited_at, title, body, folder, tags)
			VALUES ($1, now(), $2, $3, $4, $5)`,
			n.ID, oldTitle, oldBody, oldFolder, oldTags); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO life_days ("date") VALUES ($1) ON CONFLICT ("date") DO NOTHING`, day); err != nil {
		return err
	}
	if exists {
		// The creation day and created timestamp never change on edit.
		_, err = tx.Exec(ctx, `
			UPDATE life_notes SET at_time=$2, title=$3, body=$4, tags=$5,
			       folder=$6, updated=$7, source='user'
			WHERE id=$1`,
			n.ID, n.Time, n.Title, n.Text, tags, n.Folder, updated)
	} else {
		_, err = tx.Exec(ctx, `
			INSERT INTO life_notes (id, day, created, at_time, title, body, tags, source, folder, updated)
			VALUES ($1,$2,$3,$4,$5,$6,$7,'user',$8,$9)`,
			n.ID, day, noteTime(n.Created), n.Time, n.Title, n.Text, tags, n.Folder, updated)
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE life_days SET notes_count=(SELECT count(*) FROM life_notes WHERE day=$1) WHERE "date"=$1`, day); err != nil {
		return err
	}
	if exists && oldDay != day {
		if _, err := tx.Exec(ctx, `UPDATE life_days SET notes_count=(SELECT count(*) FROM life_notes WHERE day=$1) WHERE "date"=$1`, oldDay); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (s *Store) GetNote(ctx context.Context, id string) (Note, error) {
	var n Note
	var day string
	var created, updated time.Time
	err := s.pool.QueryRow(ctx, `
		SELECT id, to_char(day,'YYYY-MM-DD'), created, coalesce(at_time,''),
		       coalesce(title,''), coalesce(body,''), tags, coalesce(source,''),
		       coalesce(folder,''), coalesce(updated, created)
		FROM life_notes WHERE id=$1`, id).
		Scan(&n.ID, &day, &created, &n.Time, &n.Title, &n.Text, &n.Tags, &n.Source, &n.Folder, &updated)
	if err != nil {
		return Note{}, err
	}
	n.Created = created.UTC().Format(time.RFC3339)
	n.Updated = updated.UTC().Format(time.RFC3339)
	return n, nil
}

func (s *Store) NoteHistory(ctx context.Context, id string) ([]NoteRevision, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT edited_at, coalesce(title,''), coalesce(body,''), coalesce(folder,''), tags
		FROM life_note_history WHERE note_id=$1 ORDER BY edited_at DESC, seq DESC`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []NoteRevision{}
	for rows.Next() {
		var rev NoteRevision
		var at time.Time
		if err := rows.Scan(&at, &rev.Title, &rev.Text, &rev.Folder, &rev.Tags); err != nil {
			return nil, err
		}
		rev.Edited = at.UTC().Format(time.RFC3339)
		out = append(out, rev)
	}
	return out, rows.Err()
}

func (s *Store) ListNotes(ctx context.Context, q, folder string, limit, offset int) ([]Note, bool, error) {
	args := []any{}
	where := []string{"1=1"}
	if q != "" {
		args = append(args, "%"+q+"%")
		where = append(where, "(title ILIKE $"+fmt.Sprint(len(args))+" OR body ILIKE $"+fmt.Sprint(len(args))+")")
	}
	if folder != "" {
		if folder == "__none__" {
			where = append(where, "coalesce(folder,'') = ''")
		} else {
			args = append(args, folder)
			where = append(where, "coalesce(folder,'') = $"+fmt.Sprint(len(args)))
		}
	}
	args = append(args, limit+1, offset)
	sql := `
		SELECT id, to_char(day,'YYYY-MM-DD'), created, coalesce(at_time,''),
		       coalesce(title,''), left(coalesce(body,''), 320), tags, coalesce(source,''),
		       coalesce(folder,''), coalesce(updated, created)
		FROM life_notes WHERE ` + strings.Join(where, " AND ") + `
		ORDER BY coalesce(updated, created) DESC, created DESC
		LIMIT $` + fmt.Sprint(len(args)-1) + ` OFFSET $` + fmt.Sprint(len(args))
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	out := []Note{}
	for rows.Next() {
		var n Note
		var day string
		var created, updated time.Time
		if err := rows.Scan(&n.ID, &day, &created, &n.Time, &n.Title, &n.Snippet, &n.Tags, &n.Source, &n.Folder, &updated); err != nil {
			return nil, false, err
		}
		n.Created = created.UTC().Format(time.RFC3339)
		n.Updated = updated.UTC().Format(time.RFC3339)
		out = append(out, n)
	}
	hasMore := len(out) > limit
	if hasMore {
		out = out[:limit]
	}
	return out, hasMore, rows.Err()
}

func (s *Store) NoteFolders(ctx context.Context) ([]map[string]any, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT coalesce(nullif(folder,''),'Разное') AS f, count(*)
		FROM life_notes GROUP BY f ORDER BY count(*) DESC, f`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var name string
		var count int
		if err := rows.Scan(&name, &count); err != nil {
			return nil, err
		}
		out = append(out, map[string]any{"name": name, "count": count})
	}
	return out, rows.Err()
}

func (s *Store) DeleteNote(ctx context.Context, id string) (string, error) {
	var day string
	err := s.pool.QueryRow(ctx, `DELETE FROM life_notes WHERE id=$1 RETURNING to_char(day,'YYYY-MM-DD')`, id).Scan(&day)
	if err != nil {
		return "", err
	}
	return day, s.updateNoteCount(ctx, day)
}

func (s *Store) updateNoteCount(ctx context.Context, day string) error {
	_, err := s.pool.Exec(ctx, `UPDATE life_days SET notes_count=(SELECT count(*) FROM life_notes WHERE day=$1) WHERE "date"=$1`, day)
	return err
}

// SetPlaceRange applies a place to all days in [from,to]. When onlyEmpty is
// true, days that already have a place are left untouched.
func (s *Store) SetPlaceRange(ctx context.Context, from, to string, p Place, onlyEmpty bool) (int64, error) {
	q := `UPDATE life_days SET place=$3, place_kind=$4, place_id=$5, city=$6,
		country=$7, country_key=$8, lat=$9, lon=$10,
		place_method='manual', place_confidence=1,
		prov=array_append(prov,'manual')
		WHERE "date" BETWEEN $1 AND $2`
	if onlyEmpty {
		q += ` AND (place IS NULL OR place='')`
	}
	res, err := s.pool.Exec(ctx, q, from, to, p.Name, p.Kind, p.ID, p.City, p.Country, countryKey(p.Country), p.Lat, p.Lon)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected(), nil
}

func (s *Store) scanMessages(rows pgx.Rows) ([]Message, error) {
	defer rows.Close()
	out := []Message{}
	for rows.Next() {
		var m Message
		var day string
		var sent time.Time
		if err := rows.Scan(&m.ID, &m.Seq, &m.Platform, &day, &sent, &m.Time,
			&m.Thread, &m.Person, &m.Direction, &m.Text, &m.Source); err != nil {
			return nil, err
		}
		m.Date = day
		m.SentAt = sent.UTC().Format(time.RFC3339)
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Store) MessagesForThread(ctx context.Context, day, thread, platform string) ([]Message, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, seq, coalesce(platform,'vk'), to_char(day,'YYYY-MM-DD'), sent_at, coalesce(at_time,''),
		       coalesce(thread,''), coalesce(person,''), coalesce(direction,''), coalesce(body,''), coalesce(source,'')
		FROM life_messages
		WHERE day=$1 AND thread=$2 AND coalesce(platform,'vk')=$3
		ORDER BY sent_at, seq`, day, thread, platform)
	if err != nil {
		return nil, err
	}
	return s.scanMessages(rows)
}

func (s *Store) SearchMessages(ctx context.Context, q, platform, from, to string, limit int) ([]Message, error) {
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	tokens := strings.Fields(strings.ToLower(q))
	if len(tokens) == 0 {
		return []Message{}, nil
	}
	args := []any{platform, from, to}
	conds := []string{
		"($1 = '' OR coalesce(platform,'vk') = $1)",
		"($2 = '' OR day >= NULLIF($2,'')::date)",
		"($3 = '' OR day <= NULLIF($3,'')::date)",
	}
	for _, t := range tokens {
		pat := "(^|[^[:alnum:]_])" + regexp.QuoteMeta(t)
		args = append(args, pat)
		n := len(args)
		conds = append(conds, fmt.Sprintf(
			"(body ~* $%d OR person ~* $%d OR thread ~* $%d OR source ~* $%d)", n, n, n, n))
	}
	args = append(args, limit)
	query := fmt.Sprintf(`
		SELECT id, seq, coalesce(platform,'vk'), to_char(day,'YYYY-MM-DD'), sent_at, coalesce(at_time,''),
		       coalesce(thread,''), coalesce(person,''), coalesce(direction,''), coalesce(body,''), coalesce(source,'')
		FROM life_messages
		WHERE %s
		ORDER BY day DESC, sent_at DESC, seq DESC
		LIMIT $%d`, strings.Join(conds, " AND "), len(args))
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	return s.scanMessages(rows)
}

// PersonMessages returns messages for a mapped person: a whole VK conversation
// or one participant inside a Telegram chat.
func (s *Store) PersonMessages(ctx context.Context, identities []PersonIdentity, limit int) ([]Message, error) {
	if limit <= 0 || limit > 500 {
		limit = 300
	}
	conds := []string{}
	args := []any{}
	for _, id := range identities {
		switch id.Platform {
		case "vk":
			if id.Thread != "" {
				args = append(args, id.Thread)
				conds = append(conds, fmt.Sprintf("(coalesce(platform,'vk')='vk' AND thread=$%d)", len(args)))
			} else if id.Person != "" {
				args = append(args, id.Person)
				conds = append(conds, fmt.Sprintf("(coalesce(platform,'vk')='vk' AND person=$%d)", len(args)))
			}
		case "telegram":
			if id.Thread != "" && id.Person != "" {
				args = append(args, id.Thread, id.Person)
				conds = append(conds, fmt.Sprintf("(platform='telegram' AND thread=$%d AND person=$%d)", len(args)-1, len(args)))
			} else if id.Person != "" {
				args = append(args, id.Person)
				conds = append(conds, fmt.Sprintf("(platform='telegram' AND person=$%d)", len(args)))
			}
		}
	}
	if len(conds) == 0 {
		return []Message{}, nil
	}
	args = append(args, limit)
	query := fmt.Sprintf(`
		SELECT id, seq, coalesce(platform,'vk'), to_char(day,'YYYY-MM-DD'), sent_at, coalesce(at_time,''),
		       coalesce(thread,''), coalesce(person,''), coalesce(direction,''), coalesce(body,''), coalesce(source,'')
		FROM life_messages
		WHERE %s
		ORDER BY day DESC, sent_at DESC, seq DESC
		LIMIT $%d`, strings.Join(conds, " OR "), len(args))
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	return s.scanMessages(rows)
}
