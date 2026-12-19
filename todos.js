(function(){
const input = document.querySelector(".todo_txt");
const addtodoBtn = document.querySelector(".btn_submit");
const todoList = document.querySelector(".todo_list");
todoList.innerHtml = Load('todos',dateKey);
const addtodo = (e) => {
 e.preventDefault();
 if (input.value.trim().length < 1) {
   return;
 }

 const list = document.createElement("li");

 const btnChk = document.createElement("button");
 btnChk.setAttribute("class", "btn_check");
 btnChk.addEventListener("click", () =>{
  Savetodos(dateKey);
 })


 const btnDel = document.createElement("button");
 btnDel.setAttribute("class", "btn_del");
 btnDel.addEventListener("click", () => {
   todoList.removeChild(list);
   let todoEntry = document.getElementById("todoEntry").innerHTML;
   Savetodos(dateKey,todoEntry);
 });

 todoList.appendChild(list);
 list.appendChild(btnChk);
 list.insertAdjacentHTML("beforeend", `${input.value}`);
 list.appendChild(btnDel);
 input.value = "";
 let todoEntry = document.getElementById("todoEntry").innerHTML;
 Savetodos(dateKey,todoEntry);
};

addtodoBtn.addEventListener("click", addtodo);
input.addEventListener("keypress", (e) => {
 if (e.key === "Enter" && input.length > 1) {
   addtodo();
 }
 return;
});
})();