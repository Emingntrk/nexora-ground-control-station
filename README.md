# Nexora Ground Control Station

A browser-based 2D visualization of the Nexora multi-UAV simulation. The interface presents simulated vehicle telemetry, mission progress, a field view, and a camera view.

## Project structure

```text
.
├── index.html                # Page layout and interface
└── assets
    ├── css
    │   └── styles.css        # Custom interface styles
    └── js
        ├── theme.js          # Tailwind theme configuration
        └── simulation.js     # Simulation and interface behavior
```

## Getting started

Open `index.html` in a modern browser. An internet connection is required to load Tailwind CSS and the Google Fonts used by the interface.

Alternatively, serve the project directory with a local static web server and open its URL in your browser.

## Interface

The dashboard includes simulation controls, vehicle selection, environmental settings, telemetry displays, mission status, and a filtered event log. The interface and existing simulation messages are in Turkish.

## Scope

This project is a standalone browser visualization. Telemetry, camera imagery, and protocol messages are simulated in JavaScript. The application does not connect to physical aircraft or provide a live ROS 2, MAVLink, ArduPilot, or OpenCV integration.

## Dependencies

- A modern browser with JavaScript and Canvas support
- Tailwind CSS via its CDN
- Inter and JetBrains Mono via Google Fonts
