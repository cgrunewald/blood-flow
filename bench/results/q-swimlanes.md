Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| swimlanes | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 9.8 | 0.2 | 0.1 | 350.9 | 1000 |
| swimlanes | 1000 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 2.3 | 0.7 | 0.1 | 241.7 | 22 |
| swimlanes | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 1.9 | 0.3 | 0.1 | 99.6 | 30 |
| swimlanes | 1000 | 1 | zoom | rf | 16.7 | 16.8 | 16.8 | 5.4 | 0.1 | 0.1 | 350.9 | 1000 |
| swimlanes | 1000 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 2.1 | 1.0 | 0.2 | 241.7 | 22 |
| swimlanes | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.8 | 0.4 | 0.3 | 99.6 | 30 |
| swimlanes | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 11.0 | 2.9 | 1.5 | 350.9 | 1000 |
| swimlanes | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.3 | 1.7 | 0.3 | 241.7 | 22 |
| swimlanes | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.9 | 1.1 | 0.3 | 99.6 | 30 |
