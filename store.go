package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/schema.sql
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
		return nil, fmt.Errorf("migrate: %w", err)
	}
	return &Store{pool: pool}, nil
}

func (s *Store) Close() { s.pool.Close() }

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

	if _, err := tx.Exec(ctx, `TRUNCATE life_photos, life_transactions, life_notes, life_days, life_config RESTART IDENTITY CASCADE`); err != nil {
		return nil, err
	}

	meta, _ := json.Marshal(ds.Meta)
	periods, _ := json.Marshal(ds.Periods)
	devices, _ := json.Marshal(ds.Devices)
	places, _ := json.Marshal(ds.Places)
	trips, _ := json.Marshal(ds.Trips)
	if _, err := tx.Exec(ctx,
		`INSERT INTO life_config (id, meta, periods, devices, places, trips) VALUES (1,$1,$2,$3,$4,$5)`,
		meta, periods, devices, places, trips); err != nil {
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
		dayRows = append(dayRows, []any{
			day, d.PhotoCount, d.VideoCount, d.City, d.Country, d.CountryKey,
			d.Place, d.PlaceKind, d.PlaceID, d.PlaceMethod, d.PlaceConf,
			d.Lat, d.Lon, d.Device, d.Spend, d.Income, d.TxCount, d.Messages,
			d.Notes, d.Balance, d.BalanceKind, asof, d.TripID, d.TripTitle, prov,
		})
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_days"}, []string{
		"date", "photo_count", "video_count", "city", "country", "country_key",
		"place", "place_kind", "place_id", "place_method", "place_confidence",
		"lat", "lon", "device", "spend", "income", "tx_count", "messages",
		"notes_count", "balance", "balance_kind", "balance_asof", "trip_id", "trip_title", "prov",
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
			noteRows = append(noteRows, []any{
				n.ID, day, noteTime(n.Created), n.Time, n.Title, n.Text, tags, n.Source,
			})
		}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"life_notes"}, []string{
		"id", "day", "created", "at_time", "title", "body", "tags", "source",
	}, pgx.CopyFromRows(noteRows)); err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return map[string]int{
		"days": len(ds.Days), "photos": len(photoRows), "transactions": len(txRows), "notes": len(noteRows),
	}, nil
}

func (s *Store) Load(ctx context.Context) (*Dataset, error) {
	var metaJSON, periodsJSON, devicesJSON, placesJSON, tripsJSON []byte
	err := s.pool.QueryRow(ctx,
		`SELECT meta, periods, devices, places, trips FROM life_config WHERE id=1`).
		Scan(&metaJSON, &periodsJSON, &devicesJSON, &placesJSON, &tripsJSON)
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

	rows, err := s.pool.Query(ctx, `
		SELECT to_char("date",'YYYY-MM-DD'), photo_count, video_count,
		       coalesce(city,''), coalesce(country,''), coalesce(country_key,''),
		       coalesce(place,''), coalesce(place_kind,''), coalesce(place_id,''),
		       coalesce(place_method,''), place_confidence, lat, lon, coalesce(device,''),
		       spend::float8, income::float8, tx_count, messages, notes_count,
		       balance::float8, coalesce(balance_kind,''), to_char(balance_asof,'YYYY-MM-DD'),
		       coalesce(trip_id,''), coalesce(trip_title,''), prov
		FROM life_days ORDER BY "date"`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var d Day
		var asof *string
		if err := rows.Scan(
			&d.Date, &d.PhotoCount, &d.VideoCount,
			&d.City, &d.Country, &d.CountryKey,
			&d.Place, &d.PlaceKind, &d.PlaceID,
			&d.PlaceMethod, &d.PlaceConf, &d.Lat, &d.Lon, &d.Device,
			&d.Spend, &d.Income, &d.TxCount, &d.Messages, &d.Notes,
			&d.Balance, &d.BalanceKind, &asof, &d.TripID, &d.TripTitle, &d.Prov,
		); err != nil {
			rows.Close()
			return nil, err
		}
		if asof != nil {
			d.BalanceAsOf = *asof
		}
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
		       coalesce(title,''), coalesce(body,''), tags, coalesce(source,'')
		FROM life_notes ORDER BY created`)
	if err != nil {
		return nil, err
	}
	for nrows.Next() {
		var n Note
		var day string
		var created time.Time
		if err := nrows.Scan(&n.ID, &day, &created, &n.Time, &n.Title, &n.Text, &n.Tags, &n.Source); err != nil {
			nrows.Close()
			return nil, err
		}
		n.Created = created.UTC().Format(time.RFC3339)
		if d := byDate[day]; d != nil {
			d.NoteItems = append(d.NoteItems, n)
		}
	}
	if err := nrows.Err(); err != nil {
		return nil, err
	}
	nrows.Close()

	ds.ByDate = byDate
	ds.Meta.Days = len(ds.Days)
	return &ds, nil
}
