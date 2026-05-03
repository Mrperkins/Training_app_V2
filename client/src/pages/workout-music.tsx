/**
 * client/src/pages/workout-music.tsx
 *
 * Page: Workout Music. Top-level route component rendered by the wouter
 * registry in client/src/App.tsx. See AUDIT_REPORT.md for the
 * pre-launch audit notes covering every page in this directory.
 */

import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import {
  Music,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  Headphones,
  Radio,
  Zap,
  Heart,
} from "lucide-react";

interface Playlist {
  id: string;
  name: string;
  bpmRange: string;
  bpmMin: number;
  bpmMax: number;
  description: string;
  gradient: string;
  iconColor: string;
}

const playlists: Playlist[] = [
  {
    id: "warmup",
    name: "Warm-up Vibes",
    bpmRange: "100-120 BPM",
    bpmMin: 100,
    bpmMax: 120,
    description: "Light cardio, stretching",
    gradient: "from-amber-500/20 to-orange-500/20",
    iconColor: "text-amber-500",
  },
  {
    id: "steady",
    name: "Steady State",
    bpmRange: "120-140 BPM",
    bpmMin: 120,
    bpmMax: 140,
    description: "Moderate intensity, hypertrophy work",
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-500",
  },
  {
    id: "power",
    name: "Power Hour",
    bpmRange: "140-160 BPM",
    bpmMin: 140,
    bpmMax: 160,
    description: "Heavy compounds, high intensity",
    gradient: "from-purple-500/20 to-pink-500/20",
    iconColor: "text-purple-500",
  },
  {
    id: "beast",
    name: "Beast Mode",
    bpmRange: "160-180 BPM",
    bpmMin: 160,
    bpmMax: 180,
    description: "Max effort, PRs, HIIT",
    gradient: "from-red-500/20 to-rose-500/20",
    iconColor: "text-red-500",
  },
  {
    id: "cooldown",
    name: "Cool Down",
    bpmRange: "80-100 BPM",
    bpmMin: 80,
    bpmMax: 100,
    description: "Stretching, recovery",
    gradient: "from-emerald-500/20 to-teal-500/20",
    iconColor: "text-emerald-500",
  },
];

const moodButtons = [
  { label: "Energize", targetId: "power", icon: Zap },
  { label: "Focus", targetId: "steady", icon: Radio },
  { label: "Chill", targetId: "warmup", icon: Heart },
  { label: "Rage", targetId: "beast", icon: Headphones },
];

const exerciseRecommendations = [
  {
    type: "Compound Lifts",
    examples: "Squat, Bench Press, Deadlift",
    playlistId: "power",
  },
  {
    type: "Isolation Work",
    examples: "Curls, Lateral Raises, Leg Extensions",
    playlistId: "steady",
  },
  {
    type: "Cardio / HIIT",
    examples: "Sprints, Rowing, Jump Rope",
    playlistId: "beast",
  },
];

function EqualizerBars({ isPlaying }: { isPlaying: boolean }) {
  return (
    <div className="flex items-end gap-0.5 h-5" data-testid="equalizer-bars">
      <style>{`
        @keyframes eq-bar {
          0%, 100% { height: 20%; }
          50% { height: 100%; }
        }
      `}</style>
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="w-1 rounded-full bg-primary"
          style={{
            height: isPlaying ? undefined : "20%",
            animation: isPlaying
              ? `eq-bar 0.${4 + i * 2}s ease-in-out infinite ${i * 0.1}s`
              : "none",
            minHeight: "4px",
          }}
        />
      ))}
    </div>
  );
}

export default function WorkoutMusic() {
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("volt_music_pref");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.playlistId) return parsed.playlistId;
      }
    } catch {}
    return "power";
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState([70]);

  const selectedPlaylist =
    playlists.find((p) => p.id === selectedPlaylistId) || playlists[2];

  useEffect(() => {
    try {
      localStorage.setItem(
        "volt_music_pref",
        JSON.stringify({
          playlistId: selectedPlaylistId,
          playlistName: selectedPlaylist.name,
        }),
      );
    } catch {}
  }, [selectedPlaylistId, selectedPlaylist.name]);

  const handleSelectPlaylist = (id: string) => {
    setSelectedPlaylistId(id);
    setIsPlaying(true);
  };

  const handleSkipForward = () => {
    const currentIndex = playlists.findIndex(
      (p) => p.id === selectedPlaylistId,
    );
    const nextIndex = (currentIndex + 1) % playlists.length;
    setSelectedPlaylistId(playlists[nextIndex].id);
  };

  const handleSkipBack = () => {
    const currentIndex = playlists.findIndex(
      (p) => p.id === selectedPlaylistId,
    );
    const prevIndex =
      (currentIndex - 1 + playlists.length) % playlists.length;
    setSelectedPlaylistId(playlists[prevIndex].id);
  };

  const openSpotify = (playlist: Playlist) => {
    const query = encodeURIComponent(
      `workout ${playlist.name} ${playlist.bpmMin} bpm`,
    );
    window.open(
      `https://open.spotify.com/search/${query}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const openAppleMusic = (playlist: Playlist) => {
    const query = encodeURIComponent(
      `workout ${playlist.name} ${playlist.bpmMin} bpm`,
    );
    window.open(
      `https://music.apple.com/search?term=${query}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-4 space-y-5 animate-fade-in">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center">
          <Music className="h-4 w-4 text-primary-foreground" />
        </div>
        <div>
          <h1 className="text-lg font-extrabold tracking-tight" data-testid="text-page-title">
            Workout Music
          </h1>
          <p className="text-xs text-muted-foreground">
            Tempo-matched playlists for every phase
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {moodButtons.map((mood) => (
          <Button
            key={mood.label}
            variant={selectedPlaylistId === mood.targetId ? "default" : "secondary"}
            size="sm"
            onClick={() => handleSelectPlaylist(mood.targetId)}
            data-testid={`button-mood-${mood.label.toLowerCase()}`}
          >
            <mood.icon className="h-3.5 w-3.5 mr-1.5" />
            {mood.label}
          </Button>
        ))}
      </div>

      <Card data-testid="card-now-playing">
        <CardContent className="p-4 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-lg bg-gradient-to-br ${selectedPlaylist.gradient} flex items-center justify-center`}
              >
                <Music className={`h-5 w-5 ${selectedPlaylist.iconColor}`} />
              </div>
              <div>
                <p className="text-sm font-bold" data-testid="text-now-playing-name">
                  {selectedPlaylist.name}
                </p>
                <p className="text-xs text-muted-foreground" data-testid="text-now-playing-bpm">
                  {selectedPlaylist.bpmRange}
                </p>
              </div>
            </div>
            <EqualizerBars isPlaying={isPlaying} />
          </div>

          <div className="flex items-center justify-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSkipBack}
              data-testid="button-skip-back"
            >
              <SkipBack className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              onClick={() => setIsPlaying(!isPlaying)}
              data-testid="button-play-pause"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSkipForward}
              data-testid="button-skip-forward"
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center gap-3">
            <Volume2 className="h-4 w-4 text-muted-foreground shrink-0" />
            <Slider
              value={volume}
              onValueChange={setVolume}
              max={100}
              step={1}
              className="flex-1"
              data-testid="slider-volume"
            />
            <span className="text-xs text-muted-foreground tabular-nums w-7 text-right" data-testid="text-volume-value">
              {volume[0]}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-2">
        <h2 className="text-sm font-bold tracking-tight" data-testid="text-section-playlists">
          Playlists by Tempo
        </h2>
        <div className="space-y-2">
          {playlists.map((playlist) => {
            const isActive = playlist.id === selectedPlaylistId;
            return (
              <Card
                key={playlist.id}
                className={`cursor-pointer transition-all duration-200 ${isActive ? "ring-1 ring-primary" : ""}`}
                onClick={() => handleSelectPlaylist(playlist.id)}
                data-testid={`card-playlist-${playlist.id}`}
              >
                <CardContent className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-md bg-gradient-to-br ${playlist.gradient} flex items-center justify-center`}
                      >
                        <Music
                          className={`h-4 w-4 ${playlist.iconColor}`}
                        />
                      </div>
                      <div>
                        <p className="text-sm font-semibold">
                          {playlist.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {playlist.description}
                        </p>
                      </div>
                    </div>
                    <Badge variant="secondary">{playlist.bpmRange}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openSpotify(playlist);
                      }}
                      data-testid={`button-spotify-${playlist.id}`}
                    >
                      Open in Spotify
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openAppleMusic(playlist);
                      }}
                      data-testid={`button-apple-${playlist.id}`}
                    >
                      Open in Apple Music
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold tracking-tight" data-testid="text-section-recommendations">
          Exercise-Based Recommendations
        </h2>
        <Card>
          <CardContent className="p-3 space-y-3">
            {exerciseRecommendations.map((rec) => {
              const targetPlaylist = playlists.find(
                (p) => p.id === rec.playlistId,
              );
              return (
                <div
                  key={rec.type}
                  className="flex items-center justify-between gap-2 flex-wrap"
                  data-testid={`row-recommendation-${rec.playlistId}`}
                >
                  <div>
                    <p className="text-sm font-semibold">{rec.type}</p>
                    <p className="text-xs text-muted-foreground">
                      {rec.examples}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      handleSelectPlaylist(rec.playlistId)
                    }
                    data-testid={`button-rec-${rec.playlistId}`}
                  >
                    {targetPlaylist?.name}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
