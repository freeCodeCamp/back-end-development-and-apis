import express from "express";
import cors from "cors";

const app = express();

app.use(cors({ optionsSuccessStatus: 200 }));

app.use(express.static("public"));

app.get("/", (_req, res) => {
  res.sendFile(import.meta.dirname + "/views/index.html");
});

 app.get('/api', (req, res)=>{
  res.json({
    utc: new Date().getTime()
  });
});
 
app.get('/api/:date', (req, res)=>{
  let parsedDate;
  const {date}  = req.params;
  // No date provided → current date
  if (!date) {
    parsedDate = new Date();
  } else {
    // If only digits, treat as Unix timestamp in milliseconds
    parsedDate = /^\d+$/.test(date)
      ? new Date(Number(date))
      : new Date(date);
  }

  // Invalid date
  if (parsedDate.toString() === 'Invalid Date') {
    return res.json({ error: 'Invalid Date' });
  }

  res.json({
    unix: parsedDate.getTime(),
    utc: parsedDate.toUTCString()
  });
});

const PORT = 8000;
const listener = app.listen(PORT, function () {
  console.log("Your app is listening on port " + listener.address().port);
});
