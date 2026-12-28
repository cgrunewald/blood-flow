Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| database | 1000 | 1 | pan | rf | 16.7 | 16.8 | 22.3 | 13.5 | 0.1 | 0.1 | 586.2 | 1000 |
| database | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.0 | 0.6 | 0.1 | 386.3 | 5 |
| database | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 1.9 | 0.3 | 0.1 | 293.9 | 9 |
| database | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 10.7 | 0.1 | 0.1 | 586.2 | 1000 |
| database | 1000 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 1.6 | 0.8 | 0.1 | 386.3 | 7 |
| database | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.2 | 0.3 | 0.1 | 293.9 | 11 |
| database | 1000 | 1 | drag | rf | 16.7 | 16.8 | 22.3 | 13.4 | 0.1 | 0.1 | 586.2 | 1000 |
| database | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 2.2 | 0.7 | 0.1 | 386.3 | 5 |
| database | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 2.1 | 0.3 | 0.1 | 293.9 | 14 |
