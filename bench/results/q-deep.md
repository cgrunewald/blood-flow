Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deep | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 8.0 | 0.3 | 0.1 | 214.2 | 1008 |
| deep | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.0 | 0.7 | 0.2 | 165.2 | 33 |
| deep | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 1.3 | 0.2 | 0.1 | 94.8 | 56 |
| deep | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 3.0 | 0.1 | 0.1 | 214.2 | 1008 |
| deep | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 1.5 | 0.8 | 0.2 | 165.2 | 33 |
| deep | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 1.1 | 0.3 | 0.2 | 94.8 | 56 |
| deep | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 7.4 | 3.0 | 1.2 | 214.2 | 1008 |
| deep | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 2.6 | 1.3 | 0.2 | 165.2 | 33 |
| deep | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 1.7 | 0.6 | 0.2 | 94.8 | 56 |
