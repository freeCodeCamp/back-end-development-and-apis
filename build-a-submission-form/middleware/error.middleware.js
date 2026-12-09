const notFoundHandler = (req,res,next)=>{
    const error = new Error(req.originalUrl);
    error.status = 404,
    next(error)
}

function finalErrorHandler(err, req, res, next) {
  const status = err.status || 500;
  console.error(err);

  const message =
    status === 500
      ? 'Internal Server Error (Check Server Logs)'
      : err.message;

  res.status(status).json({
    error: true,
    status: status,
    message: message,
  });
}

export {notFoundHandler,finalErrorHandler}