import express from "express";
import path from "path";
const __dirname = import.meta.dirname;


import {inputValidator ,inputCleaner} from "./middleware.js"

const app = express();

app.use(express.urlencoded({extended:true}));
app.use(express.json());

app.get("/", (req,res)=>{
    res.redirect('/form');
});

app.use(express.static(path.join(__dirname,'public')));


app.get("/form", (req,res)=>{
    res.sendFile(path.join(__dirname,'public','index.html'));
});

app.post('/submit',inputCleaner,inputValidator,(req,res)=>{
    const {username,comment} = req.body;
    res.send(`Username: ${username}, Comment: ${comment || ''}`)

})

app.listen(3000,()=>{
    console.log("Server running on port 3000")
})

