import express from "express"

const app = express();

const PORT = 3000;

app.get('/', (req, res)=>{
    res.send("Welcome to home page");
});

app.get('/api/info',(req, res)=>{
    res.json({
        name: "Shows information about the application"
    });
});

app.get('/api/status', (req,res)=>{
    res.status(200).json({
        status: 200,
    });
});

app.get('/docs', (req, res)=>{
    res.redirect('/api/info');
});

app.get('/api/greet/:name', (req, res)=>{
   
    res.status(200).json({
        name: req.params.name
    });
});

app.route('/api/data')
.get((req,res)=>{
    res.status(200).json({

    })
})
.post((req, res)=>{
    res.status(201).json({
        
    })
})

app.listen(PORT,()=>{
    console.log(`Server running on ${PORT}`)
});