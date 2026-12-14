# Page checks demo

Serve these files with `python -m http.server 8080` from `demo-assets` and open
http://127.0.0.1:8080/demobank/login.html. The demo uses 127.0.0.1, which is not
the official host `localhost` listed for DemoBank, so the claimed brand is
intentionally reported as a domain mismatch. The login form points at port
8081 to demonstrate a cross-origin form action; it does not submit real data.

The other pages are available at `/demobank/clean.html` and
`/demobank/hidden-iframe.html`.
