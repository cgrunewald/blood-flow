Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| nested | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 4.5 | 0.1 | 0.1 | 200.1 | 1000 |
| nested | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 1.8 | 0.7 | 0.1 | 159.5 | 27 |
| nested | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 1.5 | 0.3 | 0.1 | 90.6 | 32 |
| nested | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 2.3 | 0.1 | 0.0 | 200.1 | 1000 |
| nested | 1000 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 1.4 | 0.7 | 0.1 | 159.5 | 27 |
| nested | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 1.3 | 0.4 | 0.2 | 90.6 | 32 |
| nested | 1000 | 1 | drag | rf | 16.7 | 16.7 | 16.8 | 4.7 | 1.6 | 0.7 | 200.1 | 1000 |
| nested | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 2.0 | 1.1 | 0.1 | 159.5 | 27 |
| nested | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 1.5 | 0.6 | 0.2 | 90.6 | 32 |
