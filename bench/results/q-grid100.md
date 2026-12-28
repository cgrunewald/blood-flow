Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| grid | 100 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 2.0 | 0.1 | 0.1 | 92.3 | 100 |
| grid | 100 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 2.4 | 0.5 | 0.1 | 82.7 | 54 |
| grid | 100 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 1.8 | 0.3 | 0.1 | 98.0 | 100 |
| grid | 100 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 1.2 | 0.2 | 0.1 | 92.3 | 100 |
| grid | 100 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 1.8 | 0.6 | 0.2 | 82.7 | 54 |
| grid | 100 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.2 | 0.2 | 0.1 | 98.0 | 100 |
| grid | 100 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 2.9 | 0.9 | 0.3 | 92.3 | 100 |
| grid | 100 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 2.9 | 1.0 | 0.3 | 82.7 | 72 |
| grid | 100 | 1 | drag | bf | 16.7 | 16.7 | 16.7 | 2.3 | 0.8 | 0.2 | 98.0 | 100 |
