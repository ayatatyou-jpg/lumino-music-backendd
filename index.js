const express = require("express");
const {
  Client,
  GatewayIntentBits,
  PermissionsBitField
} = require("discord.js");

const {
  Player,
  useMainPlayer,
  useQueue,
  useTimeline
} = require("discord-player");

const {
  YouTubeDlpExtractor,
  setFFmpegPath
} = require("discord-player-youtubedlp");

const ffmpeg = require("ffmpeg-static");

setFFmpegPath(ffmpeg);

const app = express();

const PORT = process.env.PORT || 10000;

const BOT_TOKEN = process.env.BOT_TOKEN;
const API_SECRET = process.env.API_SECRET;

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN is missing.");
  process.exit(1);
}

if (!API_SECRET) {
  console.error("API_SECRET is missing.");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const player = new Player(client);

async function setupPlayer() {
  await player.extractors.register(YouTubeDlpExtractor, {
    searchLimit: 1,
    playlistSearchLimit: 50,
    searchTimeoutMs: 6000,
    videoTimeoutMs: 7000,
    ytdlpTimeoutMs: 25000,
    infoCacheTtlMs: 120000,
    debug: false
  });
}

function authorized(req, res) {
  const supplied = req.headers["x-api-key"];

  if (!supplied || supplied !== API_SECRET) {
    res.status(401).json({
      ok: false,
      error: "Unauthorized"
    });

    return false;
  }

  return true;
}

function cleanError(error) {
  if (!error) return "Unknown error.";

  let text = error.message || String(error);

  text = text.replace(/\r?\n/g, " ");

  if (text.length > 500) {
    text = text.substring(0, 500) + "...";
  }

  return text;
}

app.get("/", (req, res) => {
  res.json({
    ok: true,
    service: "Lumino Music Backend",
    status: "online"
  });
});

app.get("/play", async (req, res) => {
  if (!authorized(req, res)) return;

  const guildId = String(req.query.guildId || "");
  const userId = String(req.query.userId || "");
  const query = String(req.query.q || "").trim();

  if (!guildId || !userId || !query) {
    return res.status(400).json({
      ok: false,
      error: "Missing guildId, userId or q."
    });
  }

  try {
    const guild = await client.guilds.fetch(guildId);

    if (!guild) {
      return res.status(404).json({
        ok: false,
        error: "I cannot find that server."
      });
    }

    const member = await guild.members.fetch(userId);

    if (!member) {
      return res.status(404).json({
        ok: false,
        error: "I cannot find you in this server."
      });
    }

    const voiceChannel = member.voice.channel;

    if (!voiceChannel) {
      return res.status(400).json({
        ok: false,
        error: "You must be inside a voice channel first."
      });
    }

    const botMember = guild.members.me;

    if (!botMember) {
      return res.status(500).json({
        ok: false,
        error: "Music bot member could not be found."
      });
    }

    const permissions = voiceChannel.permissionsFor(botMember);

    if (!permissions.has(PermissionsBitField.Flags.Connect)) {
      return res.status(403).json({
        ok: false,
        error: "I do not have permission to connect to that voice channel."
      });
    }

    if (!permissions.has(PermissionsBitField.Flags.Speak)) {
      return res.status(403).json({
        ok: false,
        error: "I do not have permission to speak in that voice channel."
      });
    }

    const existingChannel = botMember.voice.channel;

    if (existingChannel && existingChannel.id !== voiceChannel.id) {
      return res.status(400).json({
        ok: false,
        error: "I am already playing music in another voice channel."
      });
    }

    const mainPlayer = useMainPlayer();

    const result = await mainPlayer.play(
      voiceChannel,
      query,
      {
        nodeOptions: {
          metadata: {
            textChannelId: null
          },
          leaveOnStop: true,
          leaveOnStopCooldown: 5000,
          leaveOnEnd: true,
          leaveOnEndCooldown: 15000,
          leaveOnEmpty: true,
          leaveOnEmptyCooldown: 300000,
          skipOnNoStream: true,
          bufferingTimeout: 15000
        }
      }
    );

    const track = result.track;

    return res.json({
      ok: true,
      action: "play",
      title: track.title || track.cleanTitle || "Unknown title",
      author: track.author || "Unknown artist",
      url: track.url || track.source || "",
      thumbnail: track.thumbnail || "",
      duration: track.duration || ""
    });

  } catch (error) {
    console.error("PLAY ERROR:", error);

    return res.status(500).json({
      ok: false,
      error: cleanError(error)
    });
  }
});

app.get("/pause", async (req, res) => {
  if (!authorized(req, res)) return;

  const guildId = String(req.query.guildId || "");

  if (!guildId) {
    return res.status(400).json({
      ok: false,
      error: "Missing guildId."
    });
  }

  try {
    const timeline = useTimeline(guildId);

    if (!timeline) {
      return res.json({
        ok: false,
        error: "Nothing is playing."
      });
    }

    if (timeline.paused) {
      timeline.resume();

      return res.json({
        ok: true,
        action: "resume"
      });
    }

    timeline.pause();

    return res.json({
      ok: true,
      action: "pause"
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: cleanError(error)
    });
  }
});

app.get("/resume", async (req, res) => {
  if (!authorized(req, res)) return;

  const guildId = String(req.query.guildId || "");

  if (!guildId) {
    return res.status(400).json({
      ok: false,
      error: "Missing guildId."
    });
  }

  try {
    const timeline = useTimeline(guildId);

    if (!timeline) {
      return res.json({
        ok: false,
        error: "Nothing is playing."
      });
    }

    timeline.resume();

    return res.json({
      ok: true,
      action: "resume"
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: cleanError(error)
    });
  }
});

app.get("/skip", async (req, res) => {
  if (!authorized(req, res)) return;

  const guildId = String(req.query.guildId || "");

  if (!guildId) {
    return res.status(400).json({
      ok: false,
      error: "Missing guildId."
    });
  }

  try {
    const queue = useQueue(guildId);

    if (!queue) {
      return res.json({
        ok: false,
        error: "There is no active music queue."
      });
    }

    if (!queue.isPlaying()) {
      return res.json({
        ok: false,
        error: "Nothing is currently playing."
      });
    }

    await queue.node.skip();

    return res.json({
      ok: true,
      action: "skip"
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: cleanError(error)
    });
  }
});

app.get("/stop", async (req, res) => {
  if (!authorized(req, res)) return;

  const guildId = String(req.query.guildId || "");

  if (!guildId) {
    return res.status(400).json({
      ok: false,
      error: "Missing guildId."
    });
  }

  try {
    const queue = useQueue(guildId);

    if (!queue) {
      return res.json({
        ok: false,
        error: "There is no active music queue."
      });
    }

    await queue.delete();

    return res.json({
      ok: true,
      action: "stop"
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: cleanError(error)
    });
  }
});

app.get("/queue", async (req, res) => {
  if (!authorized(req, res)) return;

  const guildId = String(req.query.guildId || "");

  if (!guildId) {
    return res.status(400).json({
      ok: false,
      error: "Missing guildId."
    });
  }

  try {
    const queue = useQueue(guildId);

    if (!queue) {
      return res.json({
        ok: true,
        playing: false,
        tracks: []
      });
    }

    const current = queue.currentTrack;

    const tracks = queue.tracks.toArray().slice(0, 10).map((track, index) => ({
      position: index + 1,
      title: track.title || track.cleanTitle || "Unknown",
      author: track.author || "Unknown"
    }));

    return res.json({
      ok: true,
      playing: queue.isPlaying(),
      current: current
        ? {
            title: current.title || current.cleanTitle || "Unknown",
            author: current.author || "Unknown",
            duration: current.duration || ""
          }
        : null,
      tracks
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: cleanError(error)
    });
  }
});

client.once("ready", () => {
  console.log(`Music bot logged in as ${client.user.tag}`);
});

player.events.on("playerStart", (queue, track) => {
  console.log(
    `[PLAYING] ${queue.guild?.name || queue.guild?.id || "Unknown"} -> ${track.title}`
  );
});

player.events.on("error", (queue, error) => {
  console.error(
    `[QUEUE ERROR] ${queue.guild?.id || "Unknown"}:`,
    error
  );
});

player.events.on("playerError", (queue, error) => {
  console.error(
    `[PLAYER ERROR] ${queue.guild?.id || "Unknown"}:`,
    error
  );
});

async function start() {
  await setupPlayer();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`HTTP backend listening on port ${PORT}`);
  });

  await client.login(BOT_TOKEN);
}

start().catch((error) => {
  console.error("STARTUP ERROR:", error);
  process.exit(1);
});
