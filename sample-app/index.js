const express = require('express')

const app = express()
const port = Number(process.env.PORT || 3000)

app.use((request, response) => {
  response
    .status(200)
    .type('html')
    .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Brimble Sample App</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: linear-gradient(140deg, #0d3b3e, #17606a 55%, #f3e9db);
        color: #f7f5ef;
        font-family: "Trebuchet MS", sans-serif;
      }
      main {
        width: min(92vw, 720px);
        padding: 2rem;
        border-radius: 1.5rem;
        background: rgba(8, 16, 18, 0.42);
        box-shadow: 0 30px 90px rgba(0, 0, 0, 0.22);
      }
      h1 {
        margin: 0 0 1rem;
        font-family: Georgia, serif;
        font-size: clamp(2.2rem, 7vw, 3.8rem);
      }
      p {
        line-height: 1.7;
      }
      code {
        padding: 0.15rem 0.45rem;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.12);
      }
    </style>
  </head>
  <body>
    <main>
      <p>Sample deployment target</p>
      <h1>Hello from Brimble - deployed via Railpack</h1>
      <p>This app is listening on <code>${port}</code>.</p>
      <p>You requested <code>${request.originalUrl}</code>.</p>
    </main>
  </body>
</html>`)
})

app.listen(port, () => {
  console.log(`Sample app listening on ${port}`)
})
