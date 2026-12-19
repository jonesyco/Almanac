(function(){
    
   
var count = document.getElementById('wordCount');
var journalInput = document.getElementById('journalEntry');
var journalValue = document.getElementById('journalValue');
var globalWordCounter = 0;
var wordLimit = 20;

journalInput.addEventListener('keydown', function(e) {
    if (globalWordCounter >= wordLimit && e.code !== "Backspace" && e.code == "Space") {
      e.preventDefault();
      journalValue.innerHTML += journalInput.value;
      journalInput.value = ' ';
    } else if (globalWordCounter < wordLimit && e.code !== "Backspace" && e.code == "Enter") {
      e.preventDefault();
      journalValue.innerHTML += journalInput.value + "<br />";;
      journalInput.value = ' ';
    }
    SaveJournal(dateKey,journalValue.innerHTML);
});

journalInput.addEventListener('keyup', function(e) {
 wordCounter(e.target.value);
});

function isWord(str) {
    var alphaNumericFound = false;
    for (var i = 0; i < str.length; i++) {
    var code = str.charCodeAt(i);
    if ((code > 47 && code < 58) || // numeric (0-9)
        (code > 64 && code < 91) || // upper alpha (A-Z)
        (code > 96 && code < 123)) { // lower alpha (a-z)
        alphaNumericFound = true;
        return alphaNumericFound;
      }
  }
  return alphaNumericFound;
}

function wordCounter(text) {
 var text = journalInput.value.split(' ');
 var wordCount = 0;
 for (var i = 0; i < text.length; i++) {
   if (!text[i] == ' ' && isWord(text[i])) {
     wordCount++;
   }
 }
 globalWordCounter = wordCount;
 count.innerText = wordCount;
}
console.log('journal.js loaded');
})();