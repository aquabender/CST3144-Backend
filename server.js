const express = require("express");
const cors = require("cors");

const app = express();
const port = process.env.PORT || 3000;

app.use(function (req, res, next) {
    console.log(req.method + " " + req.url);
    next();
});

app.use(cors());

app.get("/", (req, res) => {
    res.send("After School Club API is running");
});

app.listen(port, () => {
    console.log("Server listening on port " + port);
});
