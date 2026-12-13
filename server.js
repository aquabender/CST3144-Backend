const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const port = process.env.PORT || 3000;

app.use(function (req, res, next) {
    console.log(req.method + " " + req.url);
    next();
});

app.use(cors());

const publicPath = path.resolve(__dirname, "staticFiles");
app.use("/images", express.static(publicPath));

app.use("/images", function (req, res) {
    res.status(404).send("Image not found!");
});

app.get("/", (req, res) => {
    res.send("After School Club API is running");
});

app.listen(port, () => {
    console.log("Server listening on port " + port);
});
