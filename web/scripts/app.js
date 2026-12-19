

let today                   = new Date();

/// Constant Variables
const displayYearContainer  = document.getElementById("displayYear");
const months                = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec",];
const currentYear           = today.getFullYear();
const globals               = [ "ZipCode", "EnableSounds", "ShowWeather"];
const toggleTheme           = document.getElementsByName("theme");
const gradientLight         = document.getElementById("gradient-rotate");
const gradientDark          = document.getElementById("gradient-rotate-dark");
const modal                 = document.getElementById("modal");
const consoleWindow         = document.getElementById("consoleWindow");
const zipCodeInput          = document.getElementById("zipCode");
const windowElement         = document.getElementById('consoleWindow');
const handle                = document.querySelector('.handle');
const panel                 = document.querySelector('.panel');
var isPanelShown = false;
const settings              = {};
settings.sound              = true;
settings.weather            = true;
settings.zipCode            = '97202';
settings.theme              = 'light';
settings.horoscope          = true;
settings.zodiacSign         = 'Scorpio';

/// Global Variables
var dateKey                 = "";
var quill                   = {};

var displayYear             = currentYear;
var tasks                   = [];
var yesterdaysTasks         = [];

/// Settings Window Variables
var initialMouseX, initialMouseY, initialWindowX, initialWindowY;
var isMaximized = false;
var barElement = document.getElementById('bar');
var prevWinPos = {};
var autoResize;
displayYearContainer.innerHTML = displayYear;



$('input[type="radio"]').on('click change', function(e) {
 switch(e.target.value){
case 'light':
  gradientDark.style.display = "none";
  gradientLight.style.display = "block";
  break;
case 'dark':
  gradientLight.style.display = "none";
  gradientDark.style.display = "block";
  break;
case 'none':
  gradientLight.style.display = "none";
  gradientDark.style.display = "none";
  break;
 }
});

function checkZip(value) {
  return (/(^\d{5}$)|(^\d{5}-\d{4}$)/).test(value);
}

/// ZipCode() : (LS) loads zipCode from localstorage and sets const settings.zipCode value. ZipCode is used to localize weather report
function ZipCode(){
  localforage.getItem("zipCode").then((value) => {
    if(CheckZip(value)){
      settings.zipCode = value;
      zipCodeInput.value = settings.zipCode;
    } else {
      ShowSnackbar("Stored ZipCode invalid. Using 97202 (Portland. OR)");
      zipCodeInput.value = '97202';
      settings.zipCode = '97202';
      SaveContent("zipCode",settings.zipCode);
    }
  });
}

/// EnableSounds() : (LS) updates localstorage with boolean from settings panel, enabling or disabling clicks
function EnableSounds(){
  localforage.getItem("enableSounds").then((value) => {
    if(value) {
      ShowSnackbar("Sound Enabled!");
      settings.sound = true;
    } else {
      ShowSnackbar("Sound Disabled!");
      settings.sound= false;
    }
  }
);
}

function EnableHoroscope(){
  localforage.getItem("enableHoroscope").then((value) => {
    if(value) {
      ShowSnackbar("Fortune Teller Enabled!");
      settings.horoscope = true;
    } else {
      ShowSnackbar("Fortune Teller Disabled!");
      settings.horoscope= false;
    }
  }
);
}
   
/// ShowWeather() : (LS) updates localstorage with boolean from settings panel, enabling or disabling weather api call
function ShowWeather(){
  localforage.getItem("showWeather").then((value) => {
    if(value){
      ShowSnackbar("Weather Enabled!");
      settings.weather = true;
    } else {
      ShowSnackbar("Weather Disabled");
      settings.weather = false;
    } 
  }
);
}
  

/// Next() : nav to next year
function Next() {
  displayYear = displayYear + 1;
  displayYearContainer.innerHTML = displayYear;
  DisplayYear(displayYear);
}

/// Previous() : nav to previous year
function Previous() {
  displayYear = displayYear - 1;
  displayYearContainer.innerHTML = displayYear;
  DisplayYear(displayYear);
}

/// DisplayYear(year) : Builds year calendar 
function DisplayYear(year) {
  let tbl = document.getElementById("calendar-body");
  tbl.innerHTML = "";
  for (let m = 0; m < months.length; m++) {
    DisplayMonth(m, year);
  }
}

/// DisplayMonth(month, year) : Builds each month
function DisplayMonth(month, year) {
  let tbl = document.getElementById("calendar-body");
  let firstDay = new Date(year, month).getDay(); 
  let daysInMonth = 32 - new Date(year, month, 32).getDate();
  let date = 1;
  let row = document.createElement("tr");
  for (let i = 0; i < daysInMonth; i++) {
    for (let j = 0; j < daysInMonth + 6; j++) {
      if (i === 0 && j < firstDay) {
        let cell = document.createElement("td");
        let cellText = document.createElement("span");
        cell.appendChild(cellText);
        cell.add;
        cell.classList.add("notCalendarDay");
        row.appendChild(cell);
      } else if (date > daysInMonth) {
        break;
      } else {
        let cell = document.createElement("td");
        let thisCellDate =
          year.toString() +
          "-" +
          (Number(month) + 1).toString() +
          "-" +
          date.toString(); 
        let cellId = thisCellDate;
        cell.id = cellId;
        let cellText = document.createElement("span");
        cellText.textContent = date;
        if (
          date === today.getDate() &&
          year === today.getFullYear() &&
          month === today.getMonth()
        ) {
          cell.classList.add("today");
        } // color today's date
        var isWeekend =
          j === 0 ||
          j === 6 ||
          j === 7 ||
          j === 13 ||
          j === 14 ||
          j === 20 ||
          j === 21 ||
          j === 27 ||
          j === 28 ||
          j === 34 ||
          j === 35;
        if (isWeekend) {
          cell.classList.add("weekend");
        } else {
          cell.classList.add("weekday");
        }
        cell.appendChild(cellText);
        row.appendChild(cell);
        date++;
      }
    }
    // appending each row into calendar body.
  }
  let thisMonth = document.createElement("td");
  let thisMonthValue = document.createTextNode(months[month]);
  thisMonth.appendChild(thisMonthValue);
  thisMonth.classList.add("month");
  row.prepend(thisMonth);
  tbl.appendChild(row);
}

// FETCH ASTROLOGY DATA
async function GetAstrologyData(weatherDate){
    console.log('GetAstrologicalData for ' + settings.zodiacSign);
    var horoscopeApiUrl = 'https://best-daily-astrology-and-horoscope-api.p.rapidapi.com/api/Detailed-Horoscope/?zodiacSign=' + settings.zodiacSign;
    console.log ('horoscopeApiUrl = ' + horoscopeApiUrl);
    const options = {
        method: 'GET',
        headers: {
            'x-rapidapi-key': '3ca653707dmsh2ceea6519de1409p1aa95ejsnbc313efd39c5',
            'x-rapidapi-host': 'best-daily-astrology-and-horoscope-api.p.rapidapi.com'
        }
    };

    try {
        const response = await fetch(horoscopeApiUrl, options);
        const result = await response.text();
        console.log(result);
        return result;
    } catch (error) {
        console.error(error);
    }
}

// RENDER ASTROLOGY DATA
async function RenderHoroscope(dateKey){
  console.log('RenderHoroscope entered for ' + dateKey);
  console.log(settings);
  // if(settings.horoscope == true){
  let apiKey = dateKey + "-horoscope";
  const container = document.getElementById('horoscopeContainer');
  localforage.getItem(apiKey).then((value) => {
    if (value !== null && value !== void 0){
      container.innerHTML = value;
    } else {
     
      var jsonResult = GetAstrologyData(dateKey);
      for (const key in jsonResult){
        if (jsonResult.hasOwnProperty(key)){
          const div = document.createElement('div');
          div.className = 'data-item';
          div.innerHTML = `<strong>${key}:</strong> ${jsonResult[key]}`;
          container.appendChild(div);
        }
      }
      SaveContent(apiKey,container.innerHTML);
    } 
  });
}

function centerElement(element) {
  if (!element) return;
   
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const elementWidth = element.offsetWidth;
  const elementHeight = element.offsetHeight;

  const centerX = (viewportWidth - elementWidth) / 2;
  const centerY = (viewportHeight - elementHeight) / 2;
debugger;
if('xpos' in element.dataset)
{
  element.style.left = `${element.dataset.xpos}px`;
  element.style.top = `${element.dataset.ypos}px`;
  element.style.transform = 'scale(1)';
  element.dataset = null;
  
} 
else 
{
  const rect = element.getBoundingClientRect();
  element.dataset.xpos = rect.left + window.scrollX;
  element.dataset.ypos = rect.top + window.scrollY;
  element.style.position = 'absolute';
  element.style.left = `${centerX}px`;
  element.style.top = `${centerY}px`;
  element.style.transform = 'scale(5)';
}
}

// FETCH WEATHER AND LUNAR API DATA
async function GetWeather(weatherDate) {
  debugger;
  let url = "";
  url =
    "https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/" + settings.zipCode + "/" +
    weatherDate +
    "?unitGroup=metric&key=7CYFXDXNF3S7KABAG8A37QWUG&contentType=json";
    
  try {
    let res = await fetch(url);
    return await res.json();
  } catch (error) {
    console.log(error);
  }
}
//https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/97202/
async function RenderWeather(weatherDate) {
  if(settings.weather == true){
  let conditions = await GetWeather(weatherDate);
  let html = "";
  let tempmin = Math.round(Number(conditions.days[0].tempmin) * 1.8 + 32);
  let tempmax = Math.round(Number(conditions.days[0].tempmax) * 1.8 + 32);
  let moonphase = conditions.days[0].moonphase;
  var lunarIcon = "",
    lunarIconTitle = "";
  if (moonphase == 0) {
    lunarIcon = "newmoon.png"; //newmoon
    lunarIconTitle = "New&nbsp;Moon";
  } else if (moonphase > 0 && moonphase < 0.25) {
    lunarIcon = "waxingcrescent.png"; //waxing crescent
    lunarIconTitle = "Waxing&nbsp;Crescent";
  } else if (moonphase == 0.25) {
    lunarIcon = "firstquarter.png"; //first quarter
    lunarIconTitle = "First&nbsp;Quarter";
  } else if (moonphase > 0.25 && moonphase < 0.5) {
    lunarIcon = "waxinggibbous.png"; //waxing gibbous
    lunarIconTitle = "Waxing&nbsp;Gibbous";
  } else if (moonphase == 0.5) {
    lunarIcon = "fullmoon.png"; //fullmoon
    lunarIconTitle = "Full&nbsp;Moon";
  } else if (moonphase > 0.5 && moonphase < 0.75) {
    lunarIcon = "waninggibbous.png"; //waning gibbous
    lunarIconTitle = "Waning&nbsp;Gibbous";
  } else if (moonphase == 0.75) {
    lunarIcon = "lastquarter.png"; //last quarter
    lunarIconTitle = "Last&nbsp;Quarter";
  } else if (moonphase > 0.75 && moonphase < 1.1) {
    lunarIcon = "waningcrescent.png"; //waning crescent
    lunarIconTitle = "Waning&nbsp;Crescent";
  } else {
    lunarIcon = "&#127799;";
    lunarIconTitle = "Spooky";
  }
  let weatherContainer = document.querySelector(".weatherContainer");
  weatherContainer.innerHTML =
    "temperature&nbsp;" +
    tempmin +
    "&#176;&nbsp;-&nbsp;" +
    tempmax +
    "&#176;&nbsp;&nbsp;<img class='moonphase' src='/images/" +
    lunarIcon +
    "' title='" +
    lunarIconTitle +
    "' /><br />&nbsp;&nbsp;moonphase:&nbsp;" +
    lunarIconTitle;
}
}




/// BuildModal(e) : Builds modal upon double-click
function BuildModal(e) {
    dateKey = e.target.id;
    let activeDate  = document.getElementById(e.target.id);
    let modalDate   = document.getElementById("modalDate");
    let saveDate    = document.getElementById("saveDate");
    let journalDate = document.getElementById("journalDate");
    let tasksDate   = document.getElementById("tasksDate");
   
    activeDate.classList.add("activeDate");
    modal.setAttribute("name", e.target.id);
    
    LoadPanels(dateKey);
    
    let ddd       = e.target.id.toString();
    let dy        = ddd.split("-")[0];
    let dm        = ddd.split("-")[1];
    let dd        = ddd.split("-")[2];
    let dateTest  = new Date(dy, dm - 1, dd);
    const options = {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    };
    var headerDate        = dateTest.toLocaleDateString(undefined, options);
    journalDate.innerHTML = headerDate;
    tasksDate.innerHTML   = headerDate;
    modalDate.innerHTML   = headerDate;
    saveDate.value        = e.target.id;
    var weatherDate       = e.target.id;

    RenderWeather(weatherDate);
    RenderHoroscope(weatherDate);
      
    ToggleVisibility(modal);
}

//VISIBILITY FUNCTIONS
/// ShowObject(object) : clear def
function ShowObject(object){
  object.classList.add("visible");
  object.classList.remove("invisible");
}

/// HideObject(object) : clear def
function HideObject(object){
  object.classList.add("invisible");
  object.classList.remove("visible");
}

/// ToggleVisibility(object) : clear def
function ToggleVisibility(object){
  if(object.classList.contains("invisible")){
    object.classList.remove("invisible");
    object.classList.add("visible");
  } else {
    object.classList.remove("visible");
    object.classList.add("invisible");
  }
}

/// No longer used ?
// function FormatDate(date) {
//   var dd = String(date.getDate()).padStart(2, '0');
//   var mm = String(date.getMonth() + 1).padStart(2, '0'); //January is 0!
//   var yyyy = date.getFullYear();

//   return dd + '-' + mm + '-' + yyyy;
// }

/// No longer used
// function GetDayOfWeek(date) {
//   var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
//   return days[date.getDay()];
// }

function FindPreviousWeekday(id) {
  var startElement = document.getElementById(id);
  while (startElement.previousElementSibling) {
      startElement = startElement.previousElementSibling;
      if (startElement.classList.contains('weekday')) {
          return startElement.id;
      }
  }
  return "No previous element with class 'weekday' found.";
}

/// LoadTasks(dateKey) : (LS) loads tasks from localstorage based on dateKey then sends to CreateCheckboxList
function LoadTasks(dateKey) {
  let apiKey = dateKey + "-tasks";
  localforage.getItem(apiKey).then((value) => {
    if(value){
      tasks = value;
      CreateCheckboxList(tasks,"taskList");
    }
    else{
      tasks = [];
    }    
});
}

/// LoadYesterdaysTasks(prevDateKey, outputTo) : (LF) loads tasks from last business day from LS and sends to CreateCheckboxList
function LoadYesterdaysTasks(prevDateKey,outputTo = null) {
  let yesterday = document.getElementById(outputTo);
  let apiKey = prevDateKey + "-tasks";
  let dateObj = new Date(prevDateKey);
  const options = {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  };
  let lbd  = document.getElementById("lbdHeading");
  let headerdateObj = dateObj.toLocaleDateString(undefined, options);
  lbd.innerHTML = "Items from "+ headerdateObj;
  yesterday.innerHTML = "None listed";

  localforage.getItem(apiKey).then((value) => {
    if (value) {
      yesterdaysTasks = value;
      CreateCheckboxList(yesterdaysTasks,outputTo);
    } else {
      yesterdaysTasks = [];
    }
  });
}

/// LoadPanels(dateKey) : called during BuildModal to load tab content 
function LoadPanels(dateKey) {
  $('#taskList').innerHTML = "";
  $('#yesterdaysTasks').innerHTML = "";
  var prevDateKey = FindPreviousWeekday(dateKey);
  LoadJournal(dateKey);
  LoadTasks(dateKey);
  LoadYesterdaysTasks(prevDateKey,"yesterdaysTasks");
}

/// CreateCheckboxList(listArray, list) : builds unordered list of tasks along with checkboxes to mark complete and delete button
function CreateCheckboxList(listArray, list) {
  var listblock = {};
  switch (list) {
    case("taskList"):
       listblock = document.getElementById(list);
       listblock.innerHTML = ''; // Clear the list

       tasks.forEach(obj => {
          let listItem = document.createElement('li');
          listItem.setAttribute('id',obj.id);
          let checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = obj.done;
          checkbox.className = 'animatedCheckbox';
          checkbox.addEventListener('change', function() {
            obj.done = this.checked;
            SaveTasks(dateKey, tasks);
          });

      let btnDel = document.createElement("button");
      btnDel.setAttribute("class", "btn_del");

      let label = document.createElement('label');
      label.textContent = obj.task;

      listItem.appendChild(checkbox);
      listItem.appendChild(label);
      listItem.appendChild(btnDel);

      listblock.appendChild(listItem);
    });
    break;
  case("yesterdaysTasks"):
        listblock = document.getElementById(list);
        listblock.innerHTML = ''; // Clear the list 
        var prevDateKey = FindPreviousWeekday(dateKey);
        yesterdaysTasks.forEach(obj => {
          let listItem = document.createElement('li');
          //listItem.setAttribute('id',obj.id);
          let checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = obj.done;
          checkbox.className = 'animatedCheckbox';
          checkbox.addEventListener('change', function() {
            obj.done = this.checked;
            SaveTasks(prevDateKey,yesterdaysTasks);
          });
          let label = document.createElement('label');
          label.textContent = obj.task;

          listItem.appendChild(checkbox);
          listItem.appendChild(label);
      

          listblock.appendChild(listItem);
      });
    break;
  }
}

/// AddTask(e) : Adds task to array, saves tasks, and sends to CreateCheckboxList
function AddTask(e) {
  e.preventDefault();
  let input = document.getElementById('taskInput');
  if (input.value) {
    tasks.push({id: tasks.length + 1, task: input.value, done: false});
    input.value = ''; // Clear the input field
    SaveTasks(dateKey, tasks);
    CreateCheckboxList(tasks,"taskList");
  }
}


/// LoadJournal(dateKey) : (LF) Loads journal entry from localstorage and outputs to editor and summary
function LoadJournal(dateKey) {
  let apiKey = dateKey + "-journal";
  var journalSpace = document.getElementsByClassName("journalSpace")[0];
  var summaryJournal = document.getElementById("summaryJournal");
  localforage.getItem(apiKey).then((value) => {
    journalSpace.setAttribute("id", "editor" + dateKey);
    JournalInit("editor" + dateKey);
    quill.root.innerHTML = value;
    // summaryJournal.innerHTML =
    //   value !== null && value !== void 0 ? value
    //     : "No journal entry recorded for today";
  });
}

function UpdateTitle() {
  let arr = [
    "Plan-A-Vacation Dude! You've earned it.",
    "Un Año Apasionante",
    "Pretty Desktop Calendar",
  ];
  let random = Math.floor(Math.random() * arr.length);
  document.title = arr[random];
}

// function UpdateBackground() {
//   let bgCanvas = document.getElementById("backgroundCanvas");
//   const pattern = trianglify({
//     width: window.innerWidth - 7,
//     height: window.innerHeight - 4,
//   });
//   $("#backgroundCanvas").fadeOut();
//   pattern.toCanvas(bgCanvas);
//   $("#backgroundCanvas").fadeIn();
// }

/// CleanUpStorage() : cleans up artifacts from empty localstorage keys
function CleanUpStorage() {
  localforage.keys().then(function (keys) {
    keys = keys.filter( ( el ) => !globals.includes( el ) );
    for (let i = 0; i < keys.length; i++) {
      localforage.getItem(keys[i]).then(function (value) {
        if (value.length == 0){
          localforage.removeItem(keys[i]);
        }
      });
    }
  });
}

function JournalInit(editorId) {
  if (document.getElementById(editorId)) {
    quill = new Quill("#" + editorId, {
      theme: "snow",
      placeholder: "type something...",
      modules: {
        imageResize: {
          displaySize: true,
        },
        toolbar: "#toolbar",
      },
    });
  }
}

/// HighlightDates() : adds the small triangle to the upper corner of each day if that day has contents
function HighlightDates() {
  localforage
    .keys()
    .then(function (keys) {
      if(keys.length > 1){
        //console.log(keys);
      for (let i = 0; i < keys.length; i++) {
        let tempDate = keys[i].replace("-tasks", "").replace("-journal", "");
          document.getElementById(tempDate).classList.add("hasEvent");
      }
 } })
    .catch(function (err) {
      // console.log(err);
    });
}

/// CheckZip(value) : not currently used
function CheckZip(value) {
  return (/(^\d{5}$)|(^\d{5}-\d{4}$)/).test(value);
}

/// LoadGlobalSettings() : executes an array of functions named in const globals
function LoadGlobalSettings() {
  for (let i = 0; i < globals.length; i++) {
    self[globals[i]]();
  }
}
    
/// Clicker() : plays small sound file if sounds are enabled in settings panel
function Clicker() {
  if (settings.sound == true) {
    document.getElementById("clickTone").play();
  }
}

//Opens the tab demarked as 'defaultOpen'
document.getElementById("defaultOpen").click();

/// ShowSnackbar() : displays snackbar message
function ShowSnackbar(msg) {
    var el = document.createElement("div");
    el.className = "snackbar";
    var y = document.getElementById("snackbar-container");
    el.innerHTML = msg;
    y.append(el);
    el.className = "snackbar show";
    setTimeout(function(){ el.className = el.className.replace("snackbar show", "snackbar"); }, 3000);
  }

/// DisplaySection() : tab control of modal
function DisplaySection(evt, tabname) {
   var i, tabcontent, tablinks;
   tabcontent = document.getElementsByClassName("tabcontent");
   for (i = 0; i < tabcontent.length; i++) {
     tabcontent[i].style.display = "none";
   }
   tablinks = document.getElementsByClassName("tablinks");
   for (i = 0; i < tablinks.length; i++) {
     tablinks[i].className = tablinks[i].className.replace(" active", "");
   }
   document.getElementById(tabname).style.display = "block";
   evt.currentTarget.className += " active";
 }


/// SaveJournal(dateKey,journal) : collects and hands off journal to SaveContent
function SaveJournal(dateKey, journal) {
  let apiKey = dateKey + "-journal";
  SaveContent(apiKey, journal);
  LoadJournal(dateKey);
}

/// SaveTasks(dayKey, obj) : saves task lists to localstorage
function SaveTasks(dayKey, obj) {
  let entryType = "-tasks";
  let apiKey =  dayKey + "-tasks";
  let entry = obj; 
  SaveContent(apiKey, entry);
}

/// SaveContent(apiKey, entry) : (LF) saves content to localstorage
function SaveContent(apiKey, entry) {
  localforage.setDriver([localforage.INDEXEDDB]).then(function () {
    localforage
      .setItem(apiKey, entry, function () {})
      .catch(function (err) {
        console.log(err);
      });
  });
}

/// DeleteJournalEntry(dateKey) : sets up call to RemoveContent with the LS key
function DeleteJournalEntry(dateKey) {
  let apiKey = dateKey + "-journal";
  RemoveContent(apiKey);
}

/// RemoveContent(apiKey) : (LF) removes content from localstorage based on key
function RemoveContent(apiKey) {
  localforage.removeItem(apiKey).then(function () {
    })
    .catch(function (err) {
      console.log(err);
    });
}



var settingsPanel = document.getElementById('settingsPanel');

settingsPanel.addEventListener('mouseover', function() {
    settingsPanel.style.bottom = '0';
});

settingsPanel.addEventListener('mouseleave', function() {
    settingsPanel.style.bottom = '-100px';
});
/// CLICK EventListeners for most things
window.addEventListener("click", (e) => {

  if (e.target == modal) {
    let activeDate = document.getElementsByClassName("activeDate");
    HideObject(modal);
    document.getElementById("defaultOpen").click();
    document.getElementById("taskList").innerHTML = "";
    document.getElementById("yesterdaysTasks").innerHTML = "";
    
    CleanUpStorage();
    HighlightDates();
    for (let i = 0; i < activeDate.length; i++) {
      activeDate[i].classList.remove("activeDate");
    }
  } else {
    let node = {};
    switch (e.target.className) {

      case "btn_del":
        node = e.target.parentNode;
        let indexToRemove = tasks.findIndex(task => task.id == node.id);
        if(indexToRemove !== -1){
          tasks.splice(indexToRemove, 1);
        }
        if (node.parentNode) node.parentNode.removeChild(node);
        SaveTasks(dateKey, tasks);
        CleanUpStorage();
        break;

     case "button addTaskBtn":
        AddTask(e);
        break;

      case "optionsBtn":
        let optionsBtn = document.getElementById("optionsBtn");
        Clicker();
        if (optionsBtn.textContent == "★") {
          optionsBtn.textContent = "☆";
        } else {
          optionsBtn.textContent = "★";
        }
        ToggleVisibility(consoleWindow);
        break;

      case "optionsClose":
        Clicker();
        ToggleVisibility(consoleWindow);
        break;

      case "consoleClose":
        HideObject(consoleWindow);
        break;

      case "showWeather hasEvent":
        if (e.target.checked) {
          SaveContent("showWeather", true);
          settings.weather = true;
          ShowSnackbar('Weather/Moonphase enabled');
        } else {
          SaveContent("showWeather", false);
          settings.weather = false;
          ShowSnackbar('Weather/Moonphase disabled');
        }
        break;

      case "enableSounds hasEvent":
        if (e.target.checked) {
          SaveContent("enableSounds", true);
          settings.sound = true;
          ShowSnackbar('Clicks enabled');
          Clicker();
        } else {
          SaveContent("enableSounds", false);
          settings.sound = false;
          ShowSnackbar('Clicks disabled');
        }
        break;

      case "button saveJournalBtn":
        var journalContent = quill.getSemanticHTML();
        SaveJournal(dateKey, journalContent);
        ShowSnackbar("Journal Saved!");
        break;

      case "button deleteDailyJournal":
        DeleteJournalEntry(dateKey, journalContent);
        ShowSnackbar("Journal Saved!");
        break;

      case "closer":
        Clicker();
        HideObject(modal);
        break;

      case "arrows previous":
        Clicker();
        Previous();
        break;

      case "arrows next":
        Clicker();
        Next();
        break;
      
      case "consoleBar":
          handleMouseDown(e);
          break;

      // case "maximizeRestore":
      //     maximizeRestore(e);
      //   break;
    }
  } 
});



/// Settings Window





//barElement.addEventListener('mousedown', handleMouseDown);

//const maximize = document.getElementById('maximize');




//maximize.addEventListener('click', maximizeRestore);
//barElement.addEventListener('dblclick', maximizeRestore);




/// BLUR EventListener for ZipCode
zipCodeInput.addEventListener("blur", (event) => {
  settings.zipCode = this.value;
  SaveContent("zipCode",settings.zipCode);
  ShowSnackbar("ZipCode updated!");
});

/// DOUBLE-CLICK EventListener for constructing and opening modal
window.addEventListener("dblclick", (e) => {
  //console.log(e.target.id + " " + e.type);
  if (e.target && e.target.nodeName == "TD") {
    BuildModal(e);
    Clicker();
  }
  // if (e.target.className == "consoleBar"){
  //   maximizeRestore();
  // }
}


);

DisplayYear(displayYear);
HighlightDates();
LoadGlobalSettings();




