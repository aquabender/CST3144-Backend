const express = require("express");
const cors = require("cors");
const path = require("path");
const { MongoClient } = require("mongodb");

require("dotenv").config({ path: path.resolve(__dirname, "config.env") });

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

async function startServer() {
    const { MONGODB_PREFIX, MONGODB_USERNAME, MONGODB_PASSWORD, MONGODB_URL } = process.env;

    if (!MONGODB_PREFIX || !MONGODB_USERNAME || !MONGODB_PASSWORD || !MONGODB_URL) {
        console.error("Complete the MongoDB settings in config.env before starting the server.");
        process.exitCode = 1;
        return;
    }

    const uri = MONGODB_PREFIX + encodeURIComponent(MONGODB_USERNAME) + ":" +
        encodeURIComponent(MONGODB_PASSWORD) + MONGODB_URL;

    let client;
    try {
        client = new MongoClient(uri);
        await client.connect();
        const db = client.db("afterSchoolClub");
        await db.command({ ping: 1 });
        console.log("Connected to MongoDB Atlas: afterSchoolClub");
    } catch (error) {
        console.error("MongoDB connection failed:", error.name, error.code || "");
        if (client) {
            await client.close();
        }
        process.exitCode = 1;
        return;
    }

    app.listen(port, () => {
        console.log("Server listening on port " + port);
    });
}

startServer();
