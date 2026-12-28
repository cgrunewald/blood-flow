Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orgchart | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 10.4 | 0.2 | 0.1 | 278.8 | 1023 |
| orgchart | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.9 | 1.0 | 0.2 | 180.7 | 19 |
| orgchart | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 2.2 | 0.4 | 0.1 | 94.9 | 50 |
| orgchart | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 3.0 | 0.2 | 0.1 | 278.8 | 1023 |
| orgchart | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 2.0 | 0.9 | 0.3 | 180.7 | 19 |
| orgchart | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.9 | 0.5 | 0.3 | 94.9 | 50 |
| orgchart | 1000 | 1 | drag | rf | 16.7 | 16.7 | 16.8 | 8.3 | 3.2 | 1.7 | 278.8 | 1023 |
| orgchart | 1000 | 1 | drag | rf-visible | 16.7 | 16.7 | 16.8 | 3.5 | 1.6 | 0.3 | 180.7 | 19 |
| orgchart | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 3.1 | 1.2 | 0.4 | 94.9 | 50 |
