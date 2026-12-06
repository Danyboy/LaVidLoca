package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"
)

type Photo struct {
	ID         string   `json:"id"`
	URL        string   `json:"url,omitempty"`
	T          string   `json:"t"`
	W          int      `json:"w"`
	H          int      `json:"h"`
	Lat        *float64 `json:"lat"`
	Lon        *float64 `json:"lon"`
	City       string   `json:"city"`
	Favorite   bool     `json:"favorite"`
	Video      bool     `json:"video"`
	Credit     string   `json:"credit,omitempty"`
	License    string   `json:"license,omitempty"`
	LicenseURL string   `json:"license_url,omitempty"`
	Source     string   `json:"source,omitempty"`
}

type NoteRevision struct {
	Edited string   `json:"edited"`
	Title  string   `json:"title,omitempty"`
	Text   string   `json:"text,omitempty"`
	Folder string   `json:"folder,omitempty"`
	Tags   []string `json:"tags,omitempty"`
}

type Note struct {
	ID      string         `json:"id"`
	Time    string         `json:"time"`
	Created string         `json:"created"`
	Updated string         `json:"updated,omitempty"`
	Title   string         `json:"title"`
	Text    string         `json:"text"`
	Tags    []string       `json:"tags"`
	Source  string         `json:"source"`
	Folder  string         `json:"folder,omitempty"`
	Snippet string         `json:"snippet,omitempty"`
	History []NoteRevision `json:"history,omitempty"`
}

type Post struct {
	ID       string   `json:"id"`
	Kind     string   `json:"kind"`
	Platform string   `json:"platform"`
	Chat     string   `json:"chat,omitempty"`
	Date     string   `json:"date"`
	Time     string   `json:"time"`
	Author   string   `json:"author"`
	Title    string   `json:"title"`
	Text     string   `json:"text"`
	URL      string   `json:"url"`
	Source   string   `json:"source"`
	Photos   []string `json:"photos,omitempty"`
}

type Video struct {
	ID        string `json:"id"`
	Platform  string `json:"platform"`
	Date      string `json:"date"`
	Time      string `json:"time"`
	Title     string `json:"title"`
	Text      string `json:"text"`
	URL       string `json:"url"`
	Thumbnail string `json:"thumbnail"`
	Source    string `json:"source"`
}

type Message struct {
	ID        string `json:"id"`
	Seq       int    `json:"seq"`
	Platform  string `json:"platform"`
	Date      string `json:"date"`
	Time      string `json:"time"`
	SentAt    string `json:"sent_at"`
	Thread    string `json:"thread"`
	Person    string `json:"person"`
	Direction string `json:"direction"`
	Text      string `json:"text"`
	Source    string `json:"source"`
}

type PersonIdentity struct {
	Platform string `json:"platform"`
	Thread   string `json:"thread"`
	Person   string `json:"person"`
	Count    int    `json:"count,omitempty"`
}

type PersonPhoto struct {
	ID   string `json:"id"`
	Date string `json:"date"`
}

type ImmichPerson struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type PersonCounts struct {
	VK       int `json:"vk"`
	Telegram int `json:"telegram"`
	Photos   int `json:"photos"`
}

type Person struct {
	ID         string           `json:"id"`
	Name       string           `json:"name"`
	Aliases    []string         `json:"aliases"`
	BirthDate  string           `json:"birth_date,omitempty"`
	Immich     []ImmichPerson   `json:"immich,omitempty"`
	Identities []PersonIdentity `json:"identities,omitempty"`
	Counts     PersonCounts     `json:"counts"`
	From       string           `json:"from,omitempty"`
	To         string           `json:"to,omitempty"`
	PhotoItems []PersonPhoto    `json:"photo_items,omitempty"`
}

type Workout struct {
	ID          string  `json:"id"`
	Date        string  `json:"date"`
	Start       string  `json:"start"`
	End         string  `json:"end"`
	Time        string  `json:"time"`
	Type        string  `json:"type"`
	Name        string  `json:"name"`
	DistanceKm  float64 `json:"distance_km"`
	DurationMin int     `json:"duration_min"`
	EnergyKcal  float64 `json:"energy_kcal"`
	Source      string  `json:"source,omitempty"`
}

type BookRef struct {
	ID     string `json:"id"`
	Title  string `json:"title"`
	Author string `json:"author,omitempty"`
}

type MusicTrack struct {
	Artist   string `json:"artist"`
	Title    string `json:"title"`
	ID       string `json:"id,omitempty"`
	Album    string `json:"album,omitempty"`
	Duration int    `json:"duration,omitempty"`
	Cover    string `json:"cover,omitempty"`
}

type MusicEvent struct {
	ID       string       `json:"id"`
	Date     string       `json:"date"`
	Day      string       `json:"day,omitempty"`
	PreBirth bool         `json:"pre_birth,omitempty"`
	Approx   bool         `json:"approx,omitempty"`
	Kind     string       `json:"kind"`
	Artist   string       `json:"artist"`
	Title    string       `json:"title"`
	Album    string       `json:"album,omitempty"`
	Year     int          `json:"year,omitempty"`
	Text     string       `json:"text,omitempty"`
	URL      string       `json:"url,omitempty"`
	Source   string       `json:"source,omitempty"`
	Cover    string       `json:"cover,omitempty"`
	Tracks   []MusicTrack `json:"tracks,omitempty"`
}

type MediaMention struct {
	Date   string `json:"date"`
	Author string `json:"author,omitempty"`
	Text   string `json:"text,omitempty"`
	URL    string `json:"url,omitempty"`
}

type MediaItem struct {
	ID             string         `json:"id"`
	Type           string         `json:"type"`
	Title          string         `json:"title"`
	OriginalTitle  string         `json:"original_title,omitempty"`
	Year           int            `json:"year,omitempty"`
	Rating         float64        `json:"rating,omitempty"`
	AudienceRating float64        `json:"audience_rating,omitempty"`
	UserRating     float64        `json:"user_rating,omitempty"`
	Favorite       bool           `json:"favorite,omitempty"`
	Watched        []string       `json:"watched,omitempty"`
	FirstWatched   string         `json:"first_watched,omitempty"`
	LastWatched    string         `json:"last_watched,omitempty"`
	Episodes       int            `json:"episodes,omitempty"`
	ReleaseDate    string         `json:"release_date,omitempty"`
	Summary        string         `json:"summary,omitempty"`
	Source         string         `json:"source,omitempty"`
	Approx         bool           `json:"approx,omitempty"`
	Date           string         `json:"date"`
	DateSource     string         `json:"date_source,omitempty"`
	Notes          []MediaMention `json:"notes,omitempty"`
	VK             []MediaMention `json:"vk,omitempty"`
	NoteLiked      bool           `json:"note_liked,omitempty"`
	NoteDisliked   bool           `json:"note_disliked,omitempty"`
	CoverFile      string         `json:"cover_file,omitempty"`
}

type MediaRef struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Type     string `json:"type"`
	Year     int    `json:"year,omitempty"`
	Favorite bool   `json:"favorite,omitempty"`
}

// LifeEvent is a hand-picked moment from the archive. Events are stored as a
// small JSON collection in life_config, just like media: they are editorial
// data, not a normalized table.
type LifeEvent struct {
	ID          string   `json:"id"`
	Date        string   `json:"date"`
	Title       string   `json:"title"`
	Summary     string   `json:"summary,omitempty"`
	Description string   `json:"description,omitempty"`
	Category    string   `json:"category,omitempty"`
	Featured    bool     `json:"featured,omitempty"`
	Favorite    bool     `json:"favorite,omitempty"`
	Approx      bool     `json:"approx,omitempty"`
	Source      string   `json:"source,omitempty"`
	URL         string   `json:"url,omitempty"`
	Photos      []string `json:"photos,omitempty"`
}

type Lyric struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Artist    string   `json:"artist,omitempty"`
	Album     string   `json:"album,omitempty"`
	Duration  int      `json:"duration,omitempty"`
	Playlists []string `json:"playlists,omitempty"`
	Text      string   `json:"text"`
	Lang      string   `json:"lang,omitempty"`
}

type EventRef struct {
	ID       string `json:"id"`
	Date     string `json:"date"`
	Title    string `json:"title"`
	Category string `json:"category,omitempty"`
	Photo    string `json:"photo,omitempty"`
	Featured bool   `json:"featured,omitempty"`
	Favorite bool   `json:"favorite,omitempty"`
	Approx   bool   `json:"approx,omitempty"`
}

type BookAnnotation struct {
	Date string `json:"date,omitempty"`
	Time string `json:"time,omitempty"`
	Text string `json:"text"`
	Note string `json:"note,omitempty"`
	Type int    `json:"type,omitempty"`
}

type Book struct {
	ID           string           `json:"id"`
	Title        string           `json:"title"`
	Author       string           `json:"author,omitempty"`
	Status       string           `json:"status,omitempty"`
	Source       string           `json:"source,omitempty"`
	Note         string           `json:"note,omitempty"`
	Cover        string           `json:"cover,omitempty"`
	Dates        []string         `json:"dates,omitempty"`
	Created      string           `json:"created,omitempty"`
	Progress     float64          `json:"progress,omitempty"`
	Finished     bool             `json:"finished,omitempty"`
	DateFinished string           `json:"date_finished,omitempty"`
	LastOpened   string           `json:"last_opened,omitempty"`
	Favorite     bool             `json:"favorite,omitempty"`
	Purchased    string           `json:"purchased,omitempty"`
	Genre        string           `json:"genre,omitempty"`
	Description  string           `json:"description,omitempty"`
	CoverURL     string           `json:"cover_url,omitempty"`
	CoverFile    string           `json:"cover_file,omitempty"`
	Year         int              `json:"year,omitempty"`
	Approx       bool             `json:"approx,omitempty"`
	DateSource   string           `json:"date_source,omitempty"`
	Annotations  []BookAnnotation `json:"annotations,omitempty"`
}

type Transaction struct {
	T         string  `json:"t"`
	Amount    float64 `json:"amount"`
	AmountRub float64 `json:"amount_rub"`
	Currency  string  `json:"currency"`
	Category  string  `json:"category"`
	Payee     string  `json:"payee"`
	Comment   string  `json:"comment"`
}

type Day struct {
	Date         string         `json:"date"`
	Title        string         `json:"title,omitempty"`
	Summary      string         `json:"summary,omitempty"`
	PhotoCount   int            `json:"photo_count"`
	VideoCount   int            `json:"video_count"`
	Photos       []Photo        `json:"photos"`
	City         string         `json:"city"`
	Country      string         `json:"country"`
	CountryKey   string         `json:"country_key"`
	Place        string         `json:"place"`
	PlaceKind    string         `json:"place_kind"`
	PlaceID      string         `json:"place_id"`
	PlaceMethod  string         `json:"place_method"`
	PlaceConf    *float64       `json:"place_confidence"`
	Lat          *float64       `json:"lat"`
	Lon          *float64       `json:"lon"`
	Device       string         `json:"device"`
	Spend        float64        `json:"spend"`
	Income       float64        `json:"income"`
	TxCount      int            `json:"tx_count"`
	Transactions []Transaction  `json:"transactions"`
	Messages     int            `json:"messages"`
	Notes        int            `json:"notes"`
	NoteItems    []Note         `json:"note_items,omitempty"`
	MessageItems []Message      `json:"message_items,omitempty"`
	ThreadCounts map[string]int `json:"thread_counts,omitempty"`
	Telegram     int            `json:"telegram"`
	Posts        int            `json:"posts"`
	PostItems    []Post         `json:"post_items,omitempty"`
	Videos       int            `json:"videos"`
	VideoItems   []Video        `json:"video_items,omitempty"`
	Books        int            `json:"books"`
	BookItems    []BookRef      `json:"book_items,omitempty"`
	Media        int            `json:"media"`
	MediaItems   []MediaRef     `json:"media_items,omitempty"`
	Events       int            `json:"events"`
	EventItems   []EventRef     `json:"event_items,omitempty"`
	DistanceKm   float64        `json:"distance_km"`
	WorkoutKm    float64        `json:"workout_km"`
	WalkKm       float64        `json:"walk_km"`
	HikeKm       float64        `json:"hike_km"`
	RunKm        float64        `json:"run_km"`
	BikeKm       float64        `json:"bike_km"`
	SwimKm       float64        `json:"swim_km"`
	OtherKm      float64        `json:"other_km"`
	WorkoutMin   int            `json:"workout_minutes"`
	WorkoutCount int            `json:"workout_count"`
	WorkoutItems []Workout      `json:"workout_items,omitempty"`
	Balance      *float64       `json:"balance"`
	BalanceKind  string         `json:"balance_kind"`
	BalanceAsOf  string         `json:"balance_asof"`
	Prov         []string       `json:"prov"`
	TripID       string         `json:"trip_id,omitempty"`
	TripTitle    string         `json:"trip_title,omitempty"`
}

type Place struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Kind    string  `json:"kind"`
	Lat     float64 `json:"lat"`
	Lon     float64 `json:"lon"`
	RadiusM float64 `json:"radius_m"`
	City    string  `json:"city"`
	Country string  `json:"country"`
}

type Period struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	From  string `json:"from"`
	To    string `json:"to"`
	Color string `json:"color"`
}

type Device struct {
	Model string `json:"model"`
	From  string `json:"from"`
	To    string `json:"to"`
	Kind  string `json:"kind"`
	Form  string `json:"form"`
	Era   string `json:"era"`
}

type Trip struct {
	ID         string   `json:"id"`
	Title      string   `json:"title"`
	From       string   `json:"from"`
	To         string   `json:"to"`
	Countries  []string `json:"countries"`
	Cities     []string `json:"cities"`
	PhotoCount int      `json:"photo_count"`
	Days       int      `json:"days"`
}

type BankMeta struct {
	Files        int    `json:"files"`
	Transactions int    `json:"transactions"`
	From         string `json:"from"`
	To           string `json:"to"`
	Note         string `json:"note"`
}

type Meta struct {
	Title         string    `json:"title"`
	GeneratedAt   string    `json:"generated_at"`
	MinDate       string    `json:"min_date"`
	MaxDate       string    `json:"max_date"`
	PhotoTotal    int       `json:"photo_total"`
	Days          int       `json:"days"`
	Geocoded      int       `json:"geocoded_days"`
	NotesTotal    int       `json:"notes_total"`
	MessagesTotal int       `json:"messages_total"`
	TelegramTotal int       `json:"telegram_total"`
	PostsTotal    int       `json:"posts_total"`
	VideosTotal   int       `json:"videos_total"`
	BooksTotal    int       `json:"books_total"`
	DistanceKm    float64   `json:"distance_km"`
	WorkoutKm     float64   `json:"workout_km"`
	WorkoutsTotal int       `json:"workouts_total"`
	MediaTotal    int       `json:"media_total,omitempty"`
	EventsTotal   int       `json:"events_total,omitempty"`
	LyricsTotal   int       `json:"lyrics_total,omitempty"`
	Bank          *BankMeta `json:"bank"`
	Source        string    `json:"source"`
	FixedMaxDate  bool      `json:"fixed_max_date,omitempty"`
}

type Dataset struct {
	Meta         Meta            `json:"meta"`
	Periods      []Period        `json:"periods"`
	Devices      []Device        `json:"devices"`
	Places       []Place         `json:"places"`
	Trips        []Trip          `json:"trips"`
	People       []Person        `json:"people"`
	Books        []Book          `json:"books"`
	Workouts     []Workout       `json:"workouts"`
	Music        []MusicEvent    `json:"music"`
	MusicLibrary []MusicTrack    `json:"music_library"`
	Media        []MediaItem     `json:"media"`
	Events       []LifeEvent     `json:"events"`
	Lyrics       []Lyric         `json:"lyrics"`
	Days         []Day           `json:"days"`
	ByDate       map[string]*Day `json:"-"`
}

// normalizeMusic replaces the generic title of undated VK library entries
// with the track they contain. Older exports spread those tracks over
// artificial dates and gave every event the same title, so the timeline
// showed "Из музыки VK" dozens of times instead of the songs.
func (ds *Dataset) normalizeMusic() {
	for i := range ds.Music {
		ev := &ds.Music[i]
		if ev.Kind != "spread" || len(ev.Tracks) != 1 {
			continue
		}
		switch strings.TrimSpace(ev.Title) {
		case "", "Из музыки VK", "From VK music":
		default:
			continue
		}
		tr := ev.Tracks[0]
		if strings.TrimSpace(tr.Title) == "" {
			continue
		}
		ev.Title = tr.Title
		if strings.TrimSpace(ev.Artist) == "" {
			ev.Artist = tr.Artist
		}
	}
}

func (ds *Dataset) attachMedia() {
	ds.Meta.MediaTotal = len(ds.Media)
	for i := range ds.Media {
		item := &ds.Media[i]
		if item.Date == "" {
			continue
		}
		if _, err := time.Parse("2006-01-02", item.Date); err != nil {
			continue
		}
		d := ds.ByDate[item.Date]
		if d == nil {
			ds.Days = append(ds.Days, Day{Date: item.Date})
			d = &ds.Days[len(ds.Days)-1]
			ds.ByDate[item.Date] = d
		}
		d.Media++
		d.MediaItems = append(d.MediaItems, MediaRef{
			ID: item.ID, Title: item.Title, Type: item.Type, Year: item.Year, Favorite: item.Favorite,
		})
		if !contains(d.Prov, "media") {
			d.Prov = append(d.Prov, "media")
		}
		if ds.Meta.MaxDate == "" || item.Date > ds.Meta.MaxDate {
			ds.Meta.MaxDate = item.Date
		}
		if ds.Meta.MinDate == "" || item.Date < ds.Meta.MinDate {
			ds.Meta.MinDate = item.Date
		}
	}
}

func favoriteKey(kind, id string) string {
	return kind + "\x00" + id
}

func applyFavoriteDefaults(ds *Dataset) {
	for i := range ds.Events {
		if ds.Events[i].Featured {
			ds.Events[i].Favorite = true
		}
	}
}

func applyFavorites(ds *Dataset, favorites map[string]bool) {
	for i := range ds.Media {
		if v, ok := favorites[favoriteKey("media", ds.Media[i].ID)]; ok {
			ds.Media[i].Favorite = v
		}
	}
	for i := range ds.Events {
		if v, ok := favorites[favoriteKey("event", ds.Events[i].ID)]; ok {
			ds.Events[i].Favorite = v
		}
	}
	for i := range ds.Books {
		if v, ok := favorites[favoriteKey("book", ds.Books[i].ID)]; ok {
			ds.Books[i].Favorite = v
		}
	}
}

func (ds *Dataset) attachEvents() {
	ds.Meta.EventsTotal = len(ds.Events)
	for i := range ds.Events {
		ev := &ds.Events[i]
		if ev.Date == "" {
			continue
		}
		if _, err := time.Parse("2006-01-02", ev.Date); err != nil {
			continue
		}
		d := ds.ByDate[ev.Date]
		if d == nil {
			ds.Days = append(ds.Days, Day{Date: ev.Date})
			d = &ds.Days[len(ds.Days)-1]
			ds.ByDate[ev.Date] = d
		}
		photo := ""
		if len(ev.Photos) > 0 {
			photo = ev.Photos[0]
		}
		d.Events++
		d.EventItems = append(d.EventItems, EventRef{
			ID: ev.ID, Date: ev.Date, Title: ev.Title, Category: ev.Category,
			Photo: photo, Featured: ev.Featured, Approx: ev.Approx,
		})
		if !contains(d.Prov, "events") {
			d.Prov = append(d.Prov, "events")
		}
		if ds.Meta.MaxDate == "" || ev.Date > ds.Meta.MaxDate {
			ds.Meta.MaxDate = ev.Date
		}
		if ds.Meta.MinDate == "" || ev.Date < ds.Meta.MinDate {
			ds.Meta.MinDate = ev.Date
		}
	}
}

func LoadDataset(path string) (*Dataset, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var ds Dataset
	if err := json.Unmarshal(b, &ds); err != nil {
		return nil, fmt.Errorf("parse %s: %w", path, err)
	}
	ds.normalizeMusic()
	ds.ByDate = make(map[string]*Day, len(ds.Days))
	for i := range ds.Days {
		d := &ds.Days[i]
		ds.ByDate[d.Date] = d
		if _, err := time.Parse("2006-01-02", d.Date); err != nil {
			return nil, fmt.Errorf("bad date %q in dataset", d.Date)
		}
	}
	if ds.Meta.MinDate == "" {
		ds.Meta.MinDate = "1991-01-01"
	}
	if ds.Meta.MaxDate == "" {
		ds.Meta.MaxDate = time.Now().Format("2006-01-02")
	}
	applyFavoriteDefaults(&ds)
	ds.Meta.LyricsTotal = len(ds.Lyrics)
	ds.attachMedia()
	ds.attachEvents()
	return &ds, nil
}
