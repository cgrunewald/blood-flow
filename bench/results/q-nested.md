Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nested | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 4.9 | 0.1 | 0.1 | 203.5 | 1000 |
| nested | 1000 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 2.1 | 0.8 | 0.1 | 164.2 | 27 |
| nested | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 1.5 | 0.3 | 0.1 | 115.4 | 32 |
| nested | 1000 | 1 | zoom | rf | 16.7 | 16.8 | 16.8 | 3.3 | 0.1 | 0.1 | 203.5 | 1000 |
| nested | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 2.2 | 1.1 | 0.2 | 164.2 | 27 |
| nested | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 2.1 | 0.7 | 0.3 | 115.4 | 32 |
| nested | 1000 | 1 | drag | rf | 16.7 | 16.7 | 16.8 | 5.9 | 1.9 | 0.8 | 203.5 | 1000 |
| nested | 1000 | 1 | drag | rf-visible | 16.7 | 16.7 | 16.8 | 3.2 | 1.6 | 0.2 | 164.2 | 27 |
| nested | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.3 | 0.8 | 0.2 | 115.4 | 32 |
