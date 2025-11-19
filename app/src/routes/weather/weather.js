const express = require("express");
const router = express.Router();
const { getWeather, searchLocations, getWeatherFast } = require("./weatherService");

// Get weather by location
router.post(
  "/getweather", 
  async (req, res) => {
  const { location, days } = req.body; // e.g : { "location": "Nashik,India", "days": 3 }
  if (!location) {
    return res.status(400).json({
      status: 400,
      success: false,
      error: "Location required",
    });
  }

  try {
    const weatherData = await getWeather(location, days);
    res.status(200).json({
      status: 200,
      success: true,
      data: weatherData,
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      success: false,
      error: error.message,
    });
  }
});

// Search locations
router.get(
  "/locations", 
  async (req, res) => {
  const { query } = req.query; // e.g: ?query=Nashik,India
  if (!query) {
    return res.status(400).json({
      status: 400,
      success: false,
      error: "Location query required",
    });
  }

  try {
    const locations = await searchLocations(query);
    if (!locations.length) {
      return res.status(404).json({
        status: 404,
        success: false,
        error: `No locations found for "${query}"`,
      });
    }

    res.status(200).json({
      status: 200,
      success: true,
      data: locations,
    });
  } catch (error) {
    res.status(500).json({
      status: 500,
      success: false,
      error: error.message,
    });
  }
});

// Fast weather endpoint for instant responses
router.post(
  "/getweatherfast", 
  async (req, res) => {
    try {
      // Handle case where body might be null or undefined
      if (!req.body || typeof req.body !== 'object') {
        console.log('Weather request body is null or invalid:', req.body);
        return res.status(400).json({
          status: 400,
          success: false,
          error: "Invalid request body",
        });
      }

      const { latitude, longitude } = req.body;
      
      if (!latitude || !longitude) {
        console.log('Missing coordinates - latitude:', latitude, 'longitude:', longitude);
        return res.status(400).json({
          status: 400,
          success: false,
          error: "Latitude and longitude required",
        });
      }

      console.log(`Weather request for coordinates: ${latitude}, ${longitude}`);
      const weatherData = await getWeatherFast(parseFloat(latitude), parseFloat(longitude));
      res.status(200).json({
        status: 200,
        success: true,
        data: weatherData,
      });
    } catch (error) {
      console.error('Weather API error:', error);
      res.status(500).json({
        status: 500,
        success: false,
        error: error.message,
      });
    }
  }
);

module.exports = router;
