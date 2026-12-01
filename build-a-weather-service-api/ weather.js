
import express from "express";

const router = express.Router();


const SUPPORTED_CITIES = ['London', 'Tokyo','Nairobi'];

router.get('/', (req, res)=>{
    res.json({
       SUPPORTED_CITIES 
    });
});

export default router;
