// Get the window element
let windowElement = document.getElementById('consoleWindow');

// Variables to store the initial position of the mouse and window
let initialMouseX, initialMouseY, initialWindowX, initialWindowY;

// Flag to track if the window is maximized
let isMaximized = false;

// Function to handle the mousemove event
function handleMouseMove(event) {
  // Check if the window is maximized or not dragging the bar, and return if true
  if (isMaximized) {
    return;
  }

  // Calculate the new position of the window based on the initial position and the mouse movement
  let newX = initialWindowX + event.clientX - initialMouseX;
  let newY = initialWindowY + event.clientY - initialMouseY;

  // Get the window boundaries
  let windowLeft = 0;
  let windowTop = 0;
  let windowRight = window.innerWidth - windowElement.offsetWidth;
  let windowBottom = window.innerHeight - windowElement.offsetHeight;

  // Limit the new position within the window boundaries
  newX = Math.max(windowLeft, Math.min(newX, windowRight));
  newY = Math.max(windowTop, Math.min(newY, windowBottom));

  // Update the position of the window
  windowElement.style.left = `${newX}px`;
  windowElement.style.top = `${newY}px`;
}

// Function to handle the mousedown event
function handleMouseDown(event) {
  // Store the initial position of the mouse and window
  initialMouseX = event.clientX;
  initialMouseY = event.clientY;
  initialWindowX = windowElement.offsetLeft;
  initialWindowY = windowElement.offsetTop;

  // Attach the mousemove and mouseup event listeners to the document
  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleMouseUp);
}

// Function to handle the mouseup event
function handleMouseUp() {
  // Remove the mousemove and mouseup event listeners from the document
  document.removeEventListener('mousemove', handleMouseMove);
  document.removeEventListener('mouseup', handleMouseUp);
}

// Attach the mousedown event listener to the window bar element
let barElement = document.getElementById('bar');
barElement.addEventListener('mousedown', handleMouseDown);

// Get the maximize button element and attach the click event listener
const maximize = document.getElementById('maximize');
let prevWinPos = {};
let autoResize;

// Function to handle the maximize and restore functionality
function maximizeRestore() {
  isMaximized = !isMaximized;

  if (isMaximized) {
    // Store the current window position and size
    prevWinPos['x'] = windowElement.offsetLeft;
    prevWinPos['y'] = windowElement.offsetTop;
    prevWinPos['height'] = windowElement.offsetHeight;
    prevWinPos['width'] = windowElement.offsetWidth;

    // Maximize the window
    windowElement.style.transition = '200ms';
    windowElement.style.transitionProperty = 'width, height, top, left, border-radius';
    windowElement.style.resize = 'none';
    windowElement.style.width = `${window.innerWidth}px`;
    windowElement.style.height = `${window.innerHeight}px`;
    windowElement.style.borderRadius = 0;
    windowElement.style.border = 'none';
    windowElement.style.left = 0;
    windowElement.style.top = 0;

    autoResize = () => { // Store reference to the callback function
      windowElement.style.width = `${window.innerWidth}px`;
      windowElement.style.height = `${window.innerHeight}px`;
    };

    window.addEventListener('resize', autoResize);
  } else {
    // Restore the window to its previous position and size
    windowElement.style.width = `${prevWinPos.width}px`;
    windowElement.style.height = `${prevWinPos.height}px`;
    windowElement.style.left = `${prevWinPos.x}px`;
    windowElement.style.top = `${prevWinPos.y}px`;
    windowElement.style.removeProperty('border-radius');
    windowElement.style.removeProperty('border');
    windowElement.style.removeProperty('resize');

    window.removeEventListener('resize', autoResize); // Remove the event listener

    setTimeout(() => {
      windowElement.style.removeProperty('transition');
      windowElement.style.removeProperty('transition-property');
    }, 200);
  }
}

maximize.addEventListener('click', maximizeRestore);
barElement.addEventListener('dblclick', maximizeRestore);

// Get the close button element and attach the click event listener
const close = document.getElementById('close');

close.addEventListener('click', () => {
  // Animate and remove the window
  windowElement.style.transition = '200ms';
  windowElement.style.transitionProperty = 'transform, opacity';
  windowElement.style.transform = 'scale(.8)';
  windowElement.style.opacity = 0;
  
  setTimeout(() => windowElement.remove(), 200);
});
