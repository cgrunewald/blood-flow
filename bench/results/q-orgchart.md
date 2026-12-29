Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orgchart | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 7.2 | 0.1 | 0.1 | 269.6 | 1023 |
| orgchart | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.8 | 1.0 | 0.2 | 195.6 | 19 |
| orgchart | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 2.1 | 0.4 | 0.1 | 122.3 | 50 |
| orgchart | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 3.2 | 0.3 | 0.1 | 269.6 | 1023 |
| orgchart | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 2.5 | 1.2 | 0.3 | 195.6 | 19 |
| orgchart | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 2.3 | 0.8 | 0.4 | 122.3 | 50 |
| orgchart | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 7.4 | 2.6 | 1.7 | 269.6 | 1023 |
| orgchart | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.6 | 1.6 | 0.3 | 195.6 | 19 |
| orgchart | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 2.7 | 1.1 | 0.3 | 122.3 | 50 |
