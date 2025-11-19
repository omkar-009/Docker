require("dotenv").config();
const express = require("express");
const app = express();
const router = express.Router();

const bodyParser = require("body-parser");
const pool = require("./config/db");
const path = require("path");
const cookieParser = require("cookie-parser");
const morgan = require("morgan");
const cors = require("cors");
const userRoutes = require("./routes/user/user");
const blogRoutes = require("./routes/blogs/blog");
const talkRoutes = require("./routes/talks/talk");
const postRoutes = require("./routes/posts/post");
const eventRoutes = require("./routes/events/event");
const ridesRoutes = require("./routes/rides/ride");
const leaderboardRoutes = require("./routes/leaderboard/leaderboard");
const triviaRoutes = require("./routes/trivia/trivia");
const volunteerRoutes = require("./routes/volunteer/volunteer");
const surveyRoutes = require("./routes/survey/survey");
const weatherRoutes = require("./routes/weather/weather");
const socialLoginRoutes = require("./routes/socialLogin/socialLogin");
const nearbyRoutes = require("./routes/nearby/nearby");
const sliderRoutes = require("./routes/slider/slider");
const communityRoutes = require("./routes/community/community");
const adminRoutes = require("./routes/admin/admin/admin");
const adminuserRoutes = require("./routes/admin/user/user");
const adminblogRoutes = require("./routes/admin/blog/blog");
const admineventRoutes = require("./routes/admin/events/event");
const adminpostRoutes = require("./routes/admin/posts/post");
const admintalkRoutes = require("./routes/admin/talk/talk");
const adminnewsRoutes = require("./routes/admin/news/news");
const adminannouncementsRoutes = require("./routes/admin/announcement/announcement");
const adminnearbyRoutes = require("./routes/admin/nearby/nearby");
const adminvolunteerRoutes = require("./routes/admin/volunteer/volunteer");
const adminJoinRequestsRoutes = require("./routes/admin/community/joinRequests");
const admincommunityRoutes = require("./routes/admin/community/community");
const adminTriviaRoutes = require("./routes/admin/trivia/trivia");
const adminsurveyRoutes = require("./routes/admin/survey/survey");
const adminpollsRoutes = require("./routes/admin/polls/polls");
const calendarRoutes = require("./routes/admin/calendar/calendar");
const calendarEventsRoutes = require("./routes/calendarEvents");
const donationRoutes = require("./routes/donations/donation");
const notificationRoutes = require("./routes/notifications/notification");
const sosRoutes = require("./routes/sos/sos");
const errorHandler = require("./middleware/errorHandler");
const ridesLocationRoutes = require("./routes/ride-location/ride-locations");
const ridesummary = require("./routes/posts");

// Middlewares
app.use(express.json({ limit: '50mb' })); // Increased for large base64 images
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Handle JSON parsing errors gracefully
app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
 
    
    // For pause/resume endpoints, allow empty bodies
    if (req.url.includes('/pause') || req.url.includes('/resume')) {
     
      req.body = {}; // Set empty object for pause/resume
      return next(); // Continue to the route handler
    }
    
    return res.status(400).json({
      status: 400,
      success: false,
      error: 'Invalid JSON in request body'
    });
  }
  next(error);
});

app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
app.use(morgan("dev"));
app.use(cors({ origin: true, credentials: true }));
// CORS configuration for production

const corsOptions = {

  origin: function (origin, callback) {

    // Allow requests with no origin (like mobile apps or curl requests)

    if (!origin) return callback(null, true);

    

    const allowedOrigins = [

      'https://cyclistfoundation.amcfest.in',

      'https://backendcyclistfoundation.amcfest.in',

      'http://localhost:3000',

      'http://localhost:3001',

      'http://localhost:8080',

      'http://localhost:8081',

      'http://localhost:5173',

      'http://192.168.0.120:6001',

      'http://192.168.0.104:6001'

    ];

    
 

    if (allowedOrigins.indexOf(origin) !== -1) {

      callback(null, true);

    } else {

     
      callback(new Error('Not allowed by CORS'));

    }

  },

  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],

  allowedHeaders: [

    'Content-Type', 

    'Authorization', 

    'X-Requested-With',

    'Accept',

    'Origin'

  ],

  credentials: true,

  optionsSuccessStatus: 200

};



app.use(cors(corsOptions));
// Routes
app.get("/", (req, res) => {
  res.send(
    `<marquee>
      <h1>${process.env.DEV_MODE} server side running properly</h1>
    </marquee>`
  );
});
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
app.use("/api/user", userRoutes);
app.use("/api/blog", blogRoutes);
app.use("/api/talk", talkRoutes);
app.use("/api/post", postRoutes);
app.use("/api/event", eventRoutes);
app.use("/api/ride", ridesRoutes);
app.use("/api/leaderboard", leaderboardRoutes);
app.use("/api/trivia", triviaRoutes);
app.use("/api/volunteer", volunteerRoutes);
app.use("/api/survey", surveyRoutes);
app.use("/api/weather", weatherRoutes);
app.use("/api/social", socialLoginRoutes);
app.use("/api/nearby", nearbyRoutes);
app.use("/api/slider", sliderRoutes);
app.use("/api/community", communityRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/admin/user", adminuserRoutes);
app.use("/api/admin/blog", adminblogRoutes);
app.use("/api/admin/event", admineventRoutes);
app.use("/api/admin/post", adminpostRoutes);
app.use("/api/admin/talk", admintalkRoutes);
app.use("/api/admin/nearby", adminnearbyRoutes);
app.use("/api/admin/news", adminnewsRoutes);
app.use("/api/admin/announcement", adminannouncementsRoutes);
app.use("/api/admin/volunteer", adminvolunteerRoutes);
app.use("/api/admin/community/join-requests", adminJoinRequestsRoutes);
app.use("/api/ride-location", ridesLocationRoutes);
app.use("/api/admin/community", admincommunityRoutes);
app.use("/api/admin/trivia", adminTriviaRoutes);
app.use("/api/admin/survey", adminsurveyRoutes);
app.use("/api/admin/polls", adminpollsRoutes);
app.use("/api/donations", donationRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/sos", sosRoutes);
app.use('/api/posts', ridesummary);
app.use("/api/admin/calendar", calendarRoutes);
app.use("/api/calendar-events", calendarEventsRoutes);

// const port = process.env.PORT || 3000;
// app.listen(port, () => {
//   console.log(
//     `${process.env.DEV_MODE} server side is currently running on port no ${port}`
//   );
// });

router.get("/health", (req, res) => {
  res.json({ pid: process.pid });
  console.log("Instance:", process.env.HOSTNAME);
});


app.listen(3000, "0.0.0.0", () => {
  console.log("Server running...");
});

app.use(errorHandler);