import express from "express"
import apiRouter from "./routes/api.routes.js"
import {finalErrorHandler,notFoundHandler} from './middleware/error.middleware.js'
const app = express();

app.use(express.json());
app.use(express.urlencoded({extended: true}));
app.use('/api', apiRouter);
app.use(notFoundHandler);
app.use(finalErrorHandler);

app.use((req,res,next)=>{
    console.log(req.url)
    console.log(req.method)
    next();
})

app.listen(3000, () => {
  console.log('Server is running at http://localhost:3000');
});
