const jwt = require("jsonwebtoken");

const Authorization = (req, res, next) => {
  const token =
    req.cookies.Authorization ||
    (req.headers["authorization"] &&
      req.headers["authorization"].split(" ")[1]);

  if (!token) {
    return res.status(401).json({ error: "Invalid Token, login again" });
  }

  jwt.verify(token, process.env.JWT_SECRET, (error, data) => {
    if (error) {
      if (error.name === "TokenExpiredError") {
        res.clearCookie("Authorization");
        return res
          .status(419)
          .json({ error: "Session has expired, please login again" });
      }

      console.log("Error with token:", error.message);
      res.clearCookie("Authorization");
      return res.status(419).json({ error: error.message });
    }

    req.user = data;
    next();
  });
};

module.exports = Authorization;
