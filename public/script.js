let transactions = [];

const amountInput = document.getElementById('amount');
const typeInput = document.getElementById('type');
const categoryInput = document.getElementById('category');
const dateInput = document.getElementById('date');
const noteInput = document.getElementById('note');
const addBtn = document.getElementById('addBtn');
const transactionTable = document.getElementById('transactionTable');
const exportBtn = document.getElementById('exportBtn');

let budgetChart, categoryChart;

function addTransaction() {
  const amount = parseFloat(amountInput.value);
  const type = typeInput.value;
  const category = categoryInput.value;
  const date = dateInput.value;
  const note = noteInput.value;

  if (!amount || !date || !note) {
    alert("Please fill all fields!");
    return;
  }

  transactions.push({ amount, type, category, date, note });
  renderTransactions();
  updateCharts();
  clearInputs();
}

function clearInputs() {
  amountInput.value = '';
  typeInput.value = 'Income';
  categoryInput.value = 'General';
  dateInput.value = '';
  noteInput.value = '';
}

function deleteTransaction(index) {
  transactions.splice(index, 1);
  renderTransactions();
  updateCharts();
}

function renderTransactions() {
  transactionTable.innerHTML = '';
  transactions.forEach((t, i) => {
    const row = `<tr>
      <td>${t.amount}</td>
      <td>${t.type}</td>
      <td>${t.category}</td>
      <td>${t.date}</td>
      <td>${t.note}</td>
      <td><button class="btn btn-delete" onclick="deleteTransaction(${i})">Delete</button></td>
    </tr>`;
    transactionTable.innerHTML += row;
  });
}

function exportCSV() {
  let csv = 'Amount,Type,Category,Date,Note\n';
  transactions.forEach(t => {
    csv += `${t.amount},${t.type},${t.category},${t.date},${t.note}\n`;
  });
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'transactions.csv';
  a.click();
}

function updateCharts() {
  // Income vs Expense + Balance chart
  const groupedByDate = {};
  transactions.forEach(t => {
    if (!groupedByDate[t.date]) groupedByDate[t.date] = { Income: 0, Expense: 0 };
    groupedByDate[t.date][t.type] += t.amount;
  });

  const dates = Object.keys(groupedByDate).sort();
  const incomeData = dates.map(d => groupedByDate[d].Income);
  const expenseData = dates.map(d => groupedByDate[d].Expense);
  let balance = 0;
  const balanceData = dates.map((d,i) => balance += incomeData[i] - expenseData[i]);

  const ctx1 = document.getElementById('budgetChart').getContext('2d');
  if (budgetChart) budgetChart.destroy();
  budgetChart = new Chart(ctx1, {
    type: 'bar',
    data: {
      labels: dates,
      datasets: [
        { label: 'Income', data: incomeData, backgroundColor: '#28a745' },
        { label: 'Expense', data: expenseData, backgroundColor: '#dc3545' },
        { label: 'Balance', data: balanceData, type: 'line', borderColor: '#007bff', borderWidth: 3, fill: false, tension: 0.3, yAxisID: 'y' }
      ]
    },
    options: {
      responsive: true,
      plugins: { legend: { position: 'top' } },
      scales: {
        y: { beginAtZero: true, position: 'left', title: { display: true, text: 'Amount' } },
        x: { title: { display: true, text: 'Date' } }
      }
    }
  });

  // Category-wise Pie chart
  const categoryTotals = {};
  transactions.forEach(t => categoryTotals[t.category] = (categoryTotals[t.category] || 0) + t.amount);
  const ctx2 = document.getElementById('categoryChart').getContext('2d');
  if (categoryChart) categoryChart.destroy();
  categoryChart = new Chart(ctx2, {
    type: 'pie',
    data: {
      labels: Object.keys(categoryTotals),
      datasets: [{ data: Object.values(categoryTotals), backgroundColor: ['#ff6384','#36a2eb','#ffcd56','#4bc0c0','#9966ff'] }]
    },
    options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
  });
}

addBtn.addEventListener('click', addTransaction);
exportBtn.addEventListener('click', exportCSV);
