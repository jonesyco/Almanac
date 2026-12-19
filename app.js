//CONSTANT VARIABLES
const showConsole = document.getElementById("showConsole");
const closeOptionsBtn = document.getElementById("optionsClose");
const displayYearContainer = document.getElementById("displayYear");

let today = new Date();
const currentYear = today.getFullYear();
const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];

var displayYear = currentYear;
displayYearContainer.innerHTML = displayYear;
showYear(displayYear);

function current() {
  showYear(currentYear);
}

function next() {
  displayYear = displayYear + 1;
  displayYearSpan.innerHTML = displayYear;
  showYear(displayYear);
}

function previous() {
  displayYear = displayYear - 1;
  displayYearSpan.innerHTML = displayYear;
  showYear(displayYear);
}

function showYear(year) {
  let tbl = document.getElementById("calendar-body");
  tbl.innerHTML = "";
  for (let m = 0; m < months.length; m++) {
    showMonth(m, year);
  }
}

function showMonth(month, year) {
  let tbl = document.getElementById("calendar-body");
  let firstDay = new Date(year, month).getDay();
  let daysInMonth = 32 - new Date(year, month, 32).getDate();
  let date = 1;
  let row = document.createElement("tr");
  for (let i = 0; i < daysInMonth; i++) {
    for (let j = 0; j < daysInMonth + 6; j++) {
      if (i === 0 && j < firstDay) {
        let cell = document.createElement("td");
        let cellText = document.createTextNode("");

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
        let cellText = document.createTextNode(date);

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

// FETCH WEATHER AND LUNAR API DATA
async function getWeather(weatherDate) {
  let url = "";
  url =
    "https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/97202/" +
    weatherDate +
    "?unitGroup=metric&key=7CYFXDXNF3S7KABAG8A37QWUG&contentType=json";
  try {
    let res = await fetch(url);
    return await res.json();
  } catch (error) {
    console.log(error);
  }
}

async function renderWeather(weatherDate) {
  let conditions = await getWeather(weatherDate);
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
    "&#176;&nbsp;&nbsp;<img class='moonphase' src='images/" +
    lunarIcon +
    "' title='" +
    lunarIconTitle +
    "' />&nbsp;&nbsp;moonphase:&nbsp;" +
    lunarIconTitle;
}

//CALENDAR SCROLLING

// DYNAMIC MODAL AND FORMS CREATION
var dateKey = "";
var activeDate = "";

function BuildModal(e) {
  {
    dateKey = e.target.id;
    activeDate = document.getElementById(e.target.id);
    activeDate.classList.add("activeDate");
    var modal = document.getElementById("dateModal");
    modal.setAttribute("name", e.target.id);

    let modalDate = document.getElementById("modalDate");
    let saveDate = document.getElementById("saveDate");

    LoadOutput("journal", dateKey, "journalValue", null);
    LoadOutput("todos", dateKey, "todoEntry", "todoSummary", null);
    LoadOutput("events", dateKey, "eventEntry", "eventSummary", null);

    let ddd = e.target.id.toString();
    let dy = ddd.split("-")[0];
    let dm = ddd.split("-")[1];
    let dd = ddd.split("-")[2];
    let dateTest = new Date(dy, dm - 1, dd);

    const options = {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    };
    modalDate.innerHTML = dateTest.toLocaleDateString(undefined, options);
    saveDate.value = e.target.id;
    var weatherDate = e.target.id;
    renderWeather(weatherDate);

    modal.style.transition = "200ms";
    modal.style.transitionProperty = "transform, opacity";
    modal.style.transform = "scale(1)";
    modal.style.opacity = 1;
    modal.style.display = "block";
  }
}


showConsole.addEventListener("change", (event) => {
  let windowElement = document.getElementById("consoleWindow");
  if (event.currentTarget.checked) {
    windowElement.style.transition = "200ms";
    windowElement.style.transitionProperty = "transform, opacity";
    windowElement.style.transform = "scale(1)";
    windowElement.style.opacity = 1;
  } else {
    windowElement.style.transition = "200ms";
    windowElement.style.transitionProperty = "transform, opacity";
    windowElement.style.transform = "scale(.8)";
    windowElement.style.opacity = 0;
  }
});

closeOptionsBtn.addEventListener("click", (e) => {
  let optionsElement = document.getElementById("optionsWindow");
  optionsElement.style.transition = "200ms";
  optionsElement.style.transitionProperty = "transform, opacity";
  optionsElement.style.transform = "scale(.8)";
  optionsElement.style.opacity = 0;
});

function ShowOptionsPanel() {
  let optionsBtn = document.getElementById("optionsBtn");
  if (optionsBtn.textContent == "★") {
    optionsBtn.textContent = "☆";
  } else {
    optionsBtn.textContent = "★";
  }
  let optionsElement = document.getElementById("optionsWindow");
  if (optionsElement.style.opacity == 1) {
    optionsElement.style.transition = "200ms";
    optionsElement.style.transitionProperty = "transform, opacity";
    optionsElement.style.transform = "scale(.8)";
    optionsElement.style.opacity = 0;
  } else {
    optionsElement.style.transition = "200ms";
    optionsElement.style.transitionProperty = "transform, opacity";
    optionsElement.style.transform = "scale(1)";
    optionsElement.style.opacity = 1;
  }
}

function SavePreferences(selector, color) {}
function LoadPreferences() {
  localforage.getItem(apiKey).then((value) => {
    console.log("loading " + apiKey + " data");
    document.getElementById("todoEntry").innerHTML = value;
  });
}

function Load(what, dateKey) {
  console.log("load(what,dateKey) called");
  let entryType = "-" + what;
  let apiKey = "" + dateKey + entryType + "";
  localforage.getItem(apiKey).then((value) => {
    return value;
  });
}

function LoadOutput(what, dateKey, outputOne, outputTwo = null) {
  console.log("LoadOutput(what,dateKey,outputOne, outputTwo) called");
  let entryType = "-" + what;
  let apiKey = "" + dateKey + entryType + "";
  localforage.getItem(apiKey).then((value) => {
    var div = document.createElement("div");
    div.innerHTML = value;
    var elements = div.getElementsByTagName("button");
    while (elements[0]) elements[0].parentNode.removeChild(elements[0]);
    document.getElementById(outputOne).innerHTML = value;
    let strippedValue = div.innerHTML;
    if (outputTwo !== null) {
      document.getElementById(outputTwo).innerHTML = strippedValue;
    }
  });
}

function HighlightDates() {
  localforage
    .keys()
    .then(function (keys) {
      for (let i = 0; i < keys.length; i++) {
        let tempDate = keys[i]
          .replace("-todos", "")
          .replace("-journal", "")
          .replace("-event", "");
        document.getElementById(tempDate).style.color = "red";
        document.getElementById(tempDate).style.fontWeight = "700";
        console.log(tempDate + "loaded");
      }
    })
    .catch(function (err) {
      console.log(err);
    });
}

function Savetodos(dateKey) {
  let entryType = "-todos";
  let apiKey = "" + dateKey + entryType + "";
  let entry = document.getElementById("todoEntry").innerHTML;
  SaveContent(apiKey, entry);
}

function SaveJournal(dateKey, journal) {
  let entryType = "-journal";
  let apiKey = "" + dateKey + entryType + "";
  let entry = journal;
  SaveContent(apiKey, entry);
}

var modal = document.getElementById("dateModal");
var closer = document.getElementsByClassName("closer")[0];

closer.addEventListener("click", () => {
  modal.style.transition = "200ms";
  modal.style.transitionProperty = "transform, opacity";
  modal.style.transform = "scale(.8)";
  modal.style.opacity = 0;

  setTimeout(() => windowElement.remove(), 200);
});

window.onclick = function (event) {
  if (event.target == modal) {
    modal.style.display = "none";
    activeDate.classList.remove("activeDate");
  }
};

///Displays tab content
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

//Opens the tab demarked as 'defaultOpen'
document.getElementById("defaultOpen").click();

function SaveContent(apiKey, entry) {
  localforage.setDriver([localforage.INDEXEDDB]).then(function () {
    console.log("Using:" + localforage.driver());
    localforage
      .setItem(apiKey, entry, function () {
        console.log("Saving:" + entry + " for " + apiKey);
      })
      .catch(function (err) {
        console.log(err);
      });
  });
}

window.addEventListener("click", (e) => {
  switch (e.target.className) {
    case "btn_del":
      let node = e.target.parentNode;
      if (node.parentNode) node.parentNode.removeChild(node);
      Savetodos(dateKey);
      break;

    case "btn_check":
      let chkList = e.target.parentElement;
      chkList.classList.toggle("on");
      Savetodos(dateKey);
      break;

    case "btn_submit":
  }
});

window.addEventListener("dblclick", (e) => {
  if (e.target && e.target.nodeName == "TD") {
    BuildModal(e);
  }
});
