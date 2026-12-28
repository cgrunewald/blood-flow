Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| grid | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 8.1 | 0.2 | 0.1 | 292.5 | 1000 |
| grid | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.9 | 0.9 | 0.1 | 206.0 | 54 |
| grid | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 1.9 | 0.4 | 0.1 | 95.0 | 88 |
| grid | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 4.6 | 0.1 | 0.1 | 292.5 | 1000 |
| grid | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 2.1 | 0.8 | 0.2 | 206.0 | 54 |
| grid | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.7 | 0.5 | 0.2 | 95.0 | 80 |
| grid | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 8.7 | 2.6 | 2.0 | 292.5 | 1000 |
| grid | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.9 | 1.7 | 0.3 | 206.0 | 72 |
| grid | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.4 | 0.9 | 0.3 | 95.0 | 100 |
