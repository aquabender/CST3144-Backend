const express = require("express");
const cors = require("cors");
const path = require("path");
const { MongoClient, ObjectId } = require("mongodb");

require("dotenv").config({ path: path.resolve(__dirname, "config.env") });

const app = express();
const port = process.env.PORT || 3000;

app.use(function (req, res, next) {
    console.log(req.method + " " + req.url);
    next();
});

app.use(cors());
app.use(express.json());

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
    let db;
    try {
        client = new MongoClient(uri);
        await client.connect();
        db = client.db("afterSchoolClub");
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

    app.get("/lessons", async (req, res) => {
        try {
            const collection = db.collection("lesson");
            const lessons = await collection.find({}).toArray();
            res.json(lessons);
        } catch (error) {
            console.error("Failed to retrieve lessons:", error.name);
            res.status(500).json({ error: "Could not retrieve lessons." });
        }
    });

    app.get("/teachers", async (req, res) => {
        try {
            const teachers = await db.collection("teacher").find({}).toArray();
            res.json(teachers);
        } catch (error) {
            console.error("Failed to retrieve teachers:", error.name);
            res.status(500).json({ error: "Could not retrieve teachers." });
        }
    });

    app.get("/teachers/:_id/lessons", async (req, res) => {
        if (!ObjectId.isValid(req.params._id)) {
            return res.status(400).json({ error: "Invalid teacher ID." });
        }

        try {
            const query = { _id: new ObjectId(req.params._id) };
            const teacher = await db.collection("teacher").findOne(query);
            if (!teacher) {
                return res.status(404).json({ error: "Teacher not found." });
            }

            const lessons = await db.collection("lesson").find({
                id: { $in: teacher.lessonIDs }
            }).toArray();
            res.json(lessons);
        } catch (error) {
            console.error("Failed to retrieve teacher lessons:", error.name);
            res.status(500).json({ error: "Could not retrieve teacher lessons." });
        }
    });

    app.get("/search", async (req, res) => {
        const { q = "" } = req.query;
        if (typeof q !== "string") {
            return res.status(400).json({ error: "Provide a single search term." });
        }

        const query = q.trim().toLowerCase();
        try {
            const lessons = await db.collection("lesson").find({}).toArray();
            const results = lessons.filter(lesson => {
                return lesson.topic.toLowerCase().includes(query) ||
                    lesson.location.toLowerCase().includes(query) ||
                    String(lesson.price).includes(query) ||
                    String(lesson.space).includes(query);
            });
            res.json(results);
        } catch (error) {
            console.error("Failed to search lessons:", error.name);
            res.status(500).json({ error: "Could not search lessons." });
        }
    });

    app.get("/enrolment/:lessonid", async (req, res) => {
        const lessonId = Number(req.params.lessonid);
        if (!/^[0-9]+$/.test(req.params.lessonid) || !Number.isSafeInteger(lessonId) || lessonId < 1) {
            return res.status(400).json({ error: "Enter a positive numeric lesson ID." });
        }

        try {
            const lesson = await db.collection("lesson").findOne({ id: lessonId });
            if (!lesson) {
                return res.status(404).json({ error: "Lesson not found." });
            }

            const orders = await db.collection("order").find({ lessonIDs: lessonId })
                .project({ lessonIDs: 1, spaces: 1 }).toArray();

            let enrolment = 0;
            for (const order of orders) {
                // Each space count has the same position as its lesson ID.
                const index = order.lessonIDs.indexOf(lessonId);
                enrolment += order.spaces[index];
            }
            res.json(enrolment);
        } catch (error) {
            console.error("Failed to calculate enrolment:", error.name);
            res.status(500).json({ error: "Could not calculate enrolment." });
        }
    });

    app.post("/orders", async (req, res) => {
        const { name, phone, lessonIDs, spaces } = req.body || {};

        if (typeof name !== "string" || !/^\p{L}+$/u.test(name) ||
            typeof phone !== "string" || !/^[0-9]+$/.test(phone)) {
            return res.status(400).json({ error: "Enter a name with letters only and a phone number with digits only." });
        }

        if (!Array.isArray(lessonIDs) || !Array.isArray(spaces) ||
            lessonIDs.length === 0 || lessonIDs.length !== spaces.length ||
            !lessonIDs.every(Number.isSafeInteger) || new Set(lessonIDs).size !== lessonIDs.length ||
            !spaces.every(count => Number.isSafeInteger(count) && count > 0)) {
            return res.status(400).json({ error: "Provide one positive space count per unique lesson ID." });
        }

        try {
            const lessons = await db.collection("lesson").find({ id: { $in: lessonIDs } }).toArray();
            for (let i = 0; i < lessonIDs.length; i++) {
                const lesson = lessons.find(item => item.id === lessonIDs[i]);
                if (!lesson) {
                    return res.status(400).json({ error: "Unknown lesson ID." });
                }
                if (spaces[i] > lesson.space) {
                    return res.status(409).json({ error: "Not enough spaces for " + lesson.topic });
                }
            }

            const order = { name, phone, lessonIDs, spaces };
            const result = await db.collection("order").insertOne(order);
            res.json(result);
        } catch (error) {
            console.error("Failed to save order:", error.name);
            res.status(500).json({ error: "Could not save order." });
        }
    });

    app.put("/lessons/:_id", async (req, res) => {
        if (!ObjectId.isValid(req.params._id)) {
            return res.status(400).json({ error: "Invalid lesson ID." });
        }

        const changes = req.body;
        if (!changes || Array.isArray(changes) || Object.keys(changes).length === 0) {
            return res.status(400).json({ error: "Provide lesson fields to update." });
        }

        for (const [field, value] of Object.entries(changes)) {
            if (field === "space" && Number.isSafeInteger(value) && value >= 0) {
                continue;
            }
            if (field === "price" && Number.isFinite(value) && value >= 0) {
                continue;
            }
            if (["topic", "location", "image"].includes(field) && typeof value === "string" && value.trim()) {
                continue;
            }
            return res.status(400).json({ error: "Invalid lesson field or value: " + field });
        }

        try {
            const query = { _id: new ObjectId(req.params._id) };
            const result = await db.collection("lesson").updateOne(query, { $set: changes });
            if (result.matchedCount === 0) {
                return res.status(404).json({ error: "Lesson not found." });
            }
            res.json(result);
        } catch (error) {
            console.error("Failed to update lesson:", error.name);
            res.status(500).json({ error: "Could not update lesson." });
        }
    });

    app.listen(port, () => {
        console.log("Server listening on port " + port);
    });
}

startServer();
