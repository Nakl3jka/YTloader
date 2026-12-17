const express = require('express');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;
const DOWNLOAD_DIR = path.join(__dirname, 'downloads');

if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR);

app.use(express.json());
app.use(express.static('public'));

// Krok 1: pobierz informacje o filmie i listę dostępnych rozdzielczości
app.post('/api/info', (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'Brak linku' });

  execFile('yt-dlp', ['-J', '--no-playlist', url], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
    if (err) return res.status(500).json({ error: 'Nie udało się pobrać informacji: ' + err.message });

    try {
      const info = JSON.parse(stdout);
      // Wyodrębnij dostępne rozdzielczości wideo (usuń duplikaty, posortuj)
      const heights = [...new Set(
        info.formats
          .filter(f => f.vcodec && f.vcodec !== 'none' && f.height)
          .map(f => f.height)
      )].sort((a, b) => b - a);

      res.json({
        title: info.title,
        thumbnail: info.thumbnail,
        duration: info.duration,
        heights: heights // np. [2160, 1440, 1080, 720, 480, 360]
      });
    } catch (e) {
      res.status(500).json({ error: 'Nie udało się przetworzyć informacji' });
    }
  });
});

// Krok 2: pobierz i scal, zwróć plik do przeglądarki
app.post('/api/download', (req, res) => {
  const { url, height } = req.body;
  if (!url || !height) return res.status(400).json({ error: 'Brak parametrów' });

  const filename = `video_${Date.now()}.mp4`;
  const outputPath = path.join(DOWNLOAD_DIR, filename);

  // Wybór formatu: najlepsze wideo z określoną wysokością + najlepsze audio, scal do mp4
  const formatSelector = `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]`;

  execFile('yt-dlp', [
    '-f', formatSelector,
    '--merge-output-format', 'mp4',
    '-o', outputPath,
    '--no-playlist',
    url
  ], { maxBuffer: 50 * 1024 * 1024 }, (err) => {
    if (err) {
      return res.status(500).json({ error: 'Pobieranie nie powiodło się: ' + err.message });
    }

    res.download(outputPath, filename, () => {
      // Po wysłaniu usuń plik tymczasowy
      fs.unlink(outputPath, () => {});
    });
  });
});

app.listen(PORT, () => {
  console.log(`Serwer uruchomiony: http://localhost:${PORT}`);
});
