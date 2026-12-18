import { app } from "./app.ts";
import { getPort } from "./config/env.ts";
import { connectMongo } from "./config/mongodb.ts";

const port = getPort();

await connectMongo();

app.listen(port, () => console.log(`Bechedaw API listening on port ${port}`));
