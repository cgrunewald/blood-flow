Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| swimlanes | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 6.4 | 0.1 | 0.1 | 250.7 | 1000 |
| swimlanes | 1000 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 1.8 | 0.6 | 0.1 | 185.0 | 22 |
| swimlanes | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 1.4 | 0.2 | 0.1 | 127.6 | 30 |
| swimlanes | 1000 | 1 | zoom | rf | 16.7 | 16.8 | 16.8 | 4.1 | 0.1 | 0.1 | 250.7 | 1000 |
| swimlanes | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 2.2 | 1.1 | 0.2 | 185.0 | 22 |
| swimlanes | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 2.0 | 0.7 | 0.3 | 127.6 | 30 |
| swimlanes | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 8.2 | 2.2 | 1.2 | 250.7 | 1000 |
| swimlanes | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.2 | 1.6 | 0.2 | 185.0 | 22 |
| swimlanes | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 2.5 | 0.9 | 0.3 | 127.6 | 30 |
