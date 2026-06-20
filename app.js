/**
 * School of Education Project Tracking Dashboard
 * Core Application Logic
 */

// Google Sheet ID config
const SPREADSHEET_ID = '13AerAd_8hUao5NaQbu7KHLWJ299OdZ-KTUDnumY1YEY';

// Global Application State
let appState = {
    projects: [],
    filteredProjects: [],
    departments: [],
    currentTheme: 'dark', // default theme
    sortColumn: 'id',
    sortDirection: 'asc',
    charts: {
        statusDonut: null,
        deptBudgetBar: null
    },
    activeFilters: {
        search: '',
        dept: '',
        status: ''
    }
};

// ==========================================================================
// INITIALIZATION
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    setupEventListeners();
    fetchDashboardData();
});

// ==========================================================================
// THEME MANAGEMENT
// ==========================================================================
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);
}

function setTheme(theme) {
    appState.currentTheme = theme;
    localStorage.setItem('theme', theme);
    
    const body = document.body;
    const themeIcon = document.getElementById('theme-icon');
    
    if (theme === 'dark') {
        body.classList.remove('light-theme');
        body.classList.add('dark-theme');
        themeIcon.className = 'fa-solid fa-sun';
    } else {
        body.classList.remove('dark-theme');
        body.classList.add('light-theme');
        themeIcon.className = 'fa-solid fa-moon';
    }
    
    // Update charts to match theme styling if charts are initialized
    updateChartsTheme();
}

function setupEventListeners() {
    // Theme Toggle
    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
        const nextTheme = appState.currentTheme === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
    });

    // Refresh Button
    const refreshBtn = document.getElementById('btn-refresh');
    refreshBtn.addEventListener('click', () => {
        refreshBtn.classList.add('spinning');
        fetchDashboardData();
        // The spinning class will be handled asynchronously when data completes or times out
    });

    // Search Input
    document.getElementById('input-search').addEventListener('input', (e) => {
        appState.activeFilters.search = e.target.value.trim().toLowerCase();
        applyFiltersAndRender();
    });

    // Department Filter
    document.getElementById('filter-dept').addEventListener('change', (e) => {
        appState.activeFilters.dept = e.target.value;
        applyFiltersAndRender();
    });

    // Status Filter
    document.getElementById('filter-status').addEventListener('change', (e) => {
        appState.activeFilters.status = e.target.value;
        applyFiltersAndRender();
    });

    // Clear Filters Button
    document.getElementById('btn-clear-filters').addEventListener('click', () => {
        document.getElementById('input-search').value = '';
        document.getElementById('filter-dept').value = '';
        document.getElementById('filter-status').value = '';
        appState.activeFilters = { search: '', dept: '', status: '' };
        applyFiltersAndRender();
    });

    // Sorting Headers
    const headers = document.querySelectorAll('#project-table th.sortable');
    headers.forEach(header => {
        header.addEventListener('click', () => {
            const column = header.getAttribute('data-sort');
            
            // Toggle direction or change column
            if (appState.sortColumn === column) {
                appState.sortDirection = appState.sortDirection === 'asc' ? 'desc' : 'asc';
            } else {
                appState.sortColumn = column;
                appState.sortDirection = 'asc';
            }
            
            // Update UI sorting indicator
            headers.forEach(h => {
                const icon = h.querySelector('i');
                if (h === header) {
                    icon.className = appState.sortDirection === 'asc' 
                        ? 'fa-solid fa-sort-up' 
                        : 'fa-solid fa-sort-down';
                    h.classList.add('active-sort');
                } else {
                    icon.className = 'fa-solid fa-sort';
                    h.classList.remove('active-sort');
                }
            });
            
            sortAndRenderTable();
        });
    });

    // Modal Close
    document.getElementById('btn-close-modal').addEventListener('click', closeModal);
    document.getElementById('btn-modal-close-footer').addEventListener('click', closeModal);
    
    // Close modal when clicking outside
    document.getElementById('project-modal').addEventListener('click', (e) => {
        if (e.target.id === 'project-modal') {
            closeModal();
        }
    });
}

// ==========================================================================
// DATA FETCHING & PARSING (JSONP to bypass CORS)
// ==========================================================================
function fetchDashboardData() {
    updateSyncStatus('loading', 'กำลังดึงข้อมูลล่าสุด...');
    
    // Setup a timeout for safety
    const timeoutId = setTimeout(() => {
        if (appState.projects.length === 0) {
            updateSyncStatus('error', 'การเชื่อมต่อหมดเวลา (Timeout)');
            renderErrorState();
        }
        document.getElementById('btn-refresh').classList.remove('spinning');
    }, 8000);
    
    const callbackName = 'handleGoogleSheetResponse';
    
    // Clean up any old script tag
    const oldScript = document.getElementById('gviz-jsonp-script');
    if (oldScript) {
        oldScript.remove();
    }
    
    // Define the global callback handler
    window[callbackName] = function(response) {
        clearTimeout(timeoutId);
        document.getElementById('btn-refresh').classList.remove('spinning');
        
        if (!response || response.status !== 'ok') {
            console.error('Google Sheets response error:', response);
            updateSyncStatus('error', 'รูปแบบข้อมูลจาก Google Sheets ไม่ถูกต้อง');
            renderErrorState();
            return;
        }
        
        try {
            processGoogleSheetsJSON(response.table);
            
            const now = new Date();
            const timeString = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            updateSyncStatus('success', `อัปเดตล่าสุดเมื่อ ${timeString}`);
        } catch (err) {
            console.error('Error processing JSON:', err);
            updateSyncStatus('error', 'ประมวลผลข้อมูลล้มเหลว');
            renderErrorState();
        }
    };
    
    // Inject the script tag
    const script = document.createElement('script');
    script.id = 'gviz-jsonp-script';
    script.src = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=responseHandler:${callbackName}`;
    script.onerror = () => {
        clearTimeout(timeoutId);
        document.getElementById('btn-refresh').classList.remove('spinning');
        updateSyncStatus('error', 'ไม่สามารถเชื่อมต่อ Google Sheets ได้ (CORS/Network Error)');
        renderErrorState();
    };
    
    document.body.appendChild(script);
}

function updateSyncStatus(state, message) {
    const indicator = document.querySelector('.pulse-indicator');
    const statusText = document.getElementById('sync-text');
    
    indicator.className = 'pulse-indicator';
    if (state === 'loading') {
        indicator.classList.add('loading');
    } else if (state === 'error') {
        indicator.classList.add('error');
    }
    
    statusText.textContent = message;
}

function processGoogleSheetsJSON(table) {
    const cols = table.cols;
    const rows = table.rows;
    
    // Map column indexes to keys dynamically using labels
    const keyMapping = {};
    cols.forEach((col, idx) => {
        if (!col) return;
        const label = col.label ? col.label.trim() : '';
        if (label === 'รหัสโครงการ') keyMapping[idx] = 'id';
        else if (label === 'ชื่อโครงการ') keyMapping[idx] = 'name';
        else if (label === 'ผู้รับผิดชอบ') keyMapping[idx] = 'responsible';
        else if (label === 'กลุ่มงาน') keyMapping[idx] = 'dept';
        else if (label === 'งบประมาณ') keyMapping[idx] = 'budget';
        else if (label === 'ใช้ไปแล้ว') keyMapping[idx] = 'spent';
        else if (label === 'คงเหลือ') keyMapping[idx] = 'remaining';
        else if (label === 'ความคืบหน้า') keyMapping[idx] = 'progress';
        else if (label === 'สถานะ') keyMapping[idx] = 'status';
    });
    
    appState.projects = rows.map(row => {
        const proj = {
            id: 0,
            name: 'ไม่มีชื่อโครงการ',
            responsible: 'ไม่ระบุ',
            dept: 'ไม่ระบุกลุ่มงาน',
            budget: 0,
            spent: 0,
            remaining: 0,
            progress: 0,
            status: 'ยังไม่ดำเนินการ'
        };
        
        if (row && row.c) {
            row.c.forEach((cell, idx) => {
                const key = keyMapping[idx];
                if (!key) return;
                
                // cell can be null or have a v property
                let val = cell ? cell.v : null;
                
                if (key === 'id') {
                    proj.id = parseInt(val) || 0;
                } else if (key === 'name') {
                    proj.name = val ? String(val).trim() : 'ไม่มีชื่อโครงการ';
                } else if (key === 'responsible') {
                    proj.responsible = val ? String(val).trim() : 'ไม่ระบุ';
                } else if (key === 'dept') {
                    proj.dept = val ? String(val).trim() : 'ไม่ระบุกลุ่มงาน';
                } else if (key === 'budget') {
                    proj.budget = parseFloat(val) || 0;
                } else if (key === 'spent') {
                    proj.spent = parseFloat(val) || 0;
                } else if (key === 'remaining') {
                    proj.remaining = parseFloat(val) || 0;
                } else if (key === 'progress') {
                    proj.progress = parseFloat(val) || 0;
                } else if (key === 'status') {
                    proj.status = val ? String(val).trim() : 'ยังไม่ดำเนินการ';
                }
            });
        }
        
        // Recalculate remaining for mathematical precision
        proj.remaining = proj.budget - proj.spent;
        
        return proj;
    });
    
    // Extract unique departments for filter dropdown
    const depts = [...new Set(appState.projects.map(p => p.dept))].filter(d => d && d !== 'ไม่ระบุกลุ่มงาน');
    appState.departments = depts.sort();
    
    // Populate filter dropdown
    populateDeptFilter();
    
    // Process display
    applyFiltersAndRender();
}

function populateDeptFilter() {
    const select = document.getElementById('filter-dept');
    // Keep first option
    select.innerHTML = '<option value="">ทุกกลุ่มงาน</option>';
    
    appState.departments.forEach(dept => {
        const option = document.createElement('option');
        option.value = dept;
        option.textContent = dept;
        select.appendChild(option);
    });
    
    // Restore value if selected
    if (appState.activeFilters.dept) {
        select.value = appState.activeFilters.dept;
    }
}

// ==========================================================================
// RENDER KPI EXECUTIVE CARDS
// ==========================================================================
function calculateAndRenderKPIs() {
    const data = appState.filteredProjects;
    const totalProjects = data.length;
    
    let totalBudget = 0;
    let totalSpent = 0;
    let totalRemaining = 0;
    let completedCount = 0;
    
    data.forEach(p => {
        totalBudget += p.budget;
        totalSpent += p.spent;
        totalRemaining += p.remaining;
        if (p.status === 'ดำเนินการแล้ว') {
            completedCount++;
        }
    });
    
    const spentPercent = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;
    const completionRate = totalProjects > 0 ? Math.round((completedCount / totalProjects) * 100) : 0;
    
    // Format helpers
    const formatCurrency = (val) => {
        return '฿' + val.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    };
    
    // Inject values
    document.getElementById('kpi-total-projects').textContent = totalProjects.toLocaleString('th-TH');
    document.getElementById('kpi-total-budget').textContent = formatCurrency(totalBudget);
    document.getElementById('kpi-total-spent').textContent = formatCurrency(totalSpent);
    document.getElementById('kpi-total-remaining').textContent = formatCurrency(totalRemaining);
    document.getElementById('kpi-completion-rate').textContent = `${completionRate}%`;
    
    // Spent KPI progress bar
    document.getElementById('spent-percent-text').textContent = `${spentPercent}%`;
    document.getElementById('spent-progress-fill').style.width = `${spentPercent}%`;
    
    // Completed progress count footer
    document.getElementById('kpi-completed-projects-count').innerHTML = 
        `<i class="fa-solid fa-circle-check"></i> ดำเนินการแล้ว ${completedCount}/${totalProjects} โครงการ`;
}

// ==========================================================================
// RENDER CHARTS (APEXCHARTS)
// ==========================================================================
function renderCharts() {
    renderStatusDonutChart();
    renderDeptBudgetBarChart();
}

function updateChartsTheme() {
    const isDark = appState.currentTheme === 'dark';
    const textColor = isDark ? '#f3f4f6' : '#1f2937';
    const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    
    const themeOptions = {
        theme: {
            mode: isDark ? 'dark' : 'light'
        },
        chart: {
            foreColor: textColor
        }
    };
    
    if (appState.charts.statusDonut) {
        appState.charts.statusDonut.updateOptions(themeOptions);
    }
    
    if (appState.charts.deptBudgetBar) {
        // Bar charts also need grid colors updated
        appState.charts.deptBudgetBar.updateOptions({
            ...themeOptions,
            grid: {
                borderColor: gridColor
            }
        });
    }
}

function renderStatusDonutChart() {
    const statusCounts = {
        'ยังไม่ดำเนินการ': 0,
        'อยู่ระหว่างดำเนินการ': 0,
        'ดำเนินการแล้ว': 0
    };
    
    appState.filteredProjects.forEach(p => {
        if (statusCounts[p.status] !== undefined) {
            statusCounts[p.status]++;
        }
    });
    
    const series = [
        statusCounts['ยังไม่ดำเนินการ'],
        statusCounts['อยู่ระหว่างดำเนินการ'],
        statusCounts['ดำเนินการแล้ว']
    ];
    
    const options = {
        series: series,
        chart: {
            type: 'donut',
            height: 320,
            fontFamily: varColor('--font-primary'),
            background: 'transparent',
            foreColor: appState.currentTheme === 'dark' ? '#f3f4f6' : '#1f2937',
            events: {
                mounted: (chartContext, config) => {
                    // Quick fix for ApexCharts container padding
                }
            }
        },
        labels: ['ยังไม่ดำเนินการ', 'อยู่ระหว่างดำเนินการ', 'ดำเนินการแล้ว'],
        colors: ['#ef4444', '#f59e0b', '#10b981'], // Red, Orange, Green
        stroke: {
            show: true,
            width: 2,
            colors: appState.currentTheme === 'dark' ? ['#151C2C'] : ['#ffffff']
        },
        legend: {
            position: 'bottom',
            horizontalAlign: 'center',
            fontSize: '13px',
            fontFamily: varColor('--font-primary')
        },
        plotOptions: {
            pie: {
                donut: {
                    size: '70%',
                    labels: {
                        show: true,
                        total: {
                            show: true,
                            label: 'โครงการทั้งหมด',
                            fontSize: '14px',
                            fontFamily: varColor('--font-primary'),
                            color: appState.currentTheme === 'dark' ? '#9ca3af' : '#6b7280',
                            formatter: function (w) {
                                return w.globals.seriesTotals.reduce((a, b) => a + b, 0);
                            }
                        },
                        value: {
                            show: true,
                            fontSize: '24px',
                            fontFamily: 'Inter',
                            fontWeight: 700,
                            color: appState.currentTheme === 'dark' ? '#f3f4f6' : '#1f2937',
                            formatter: function (val) {
                                return parseInt(val);
                            }
                        }
                    }
                }
            }
        },
        theme: {
            mode: appState.currentTheme === 'dark' ? 'dark' : 'light'
        },
        tooltip: {
            y: {
                formatter: function (val) {
                    return val + " โครงการ";
                }
            }
        },
        dataLabels: {
            enabled: false
        }
    };
    
    const chartDiv = document.getElementById('status-donut-chart');
    chartDiv.innerHTML = '';
    
    appState.charts.statusDonut = new ApexCharts(chartDiv, options);
    appState.charts.statusDonut.render();
}

function renderDeptBudgetBarChart() {
    // Summarize Budget and Spent per Department
    const deptSummary = {};
    
    appState.filteredProjects.forEach(p => {
        if (!deptSummary[p.dept]) {
            deptSummary[p.dept] = { budget: 0, spent: 0 };
        }
        deptSummary[p.dept].budget += p.budget;
        deptSummary[p.dept].spent += p.spent;
    });
    
    const categories = Object.keys(deptSummary);
    const budgetSeries = categories.map(cat => deptSummary[cat].budget);
    const spentSeries = categories.map(cat => deptSummary[cat].spent);
    
    const options = {
        series: [
            { name: 'งบประมาณที่จัดสรร', data: budgetSeries },
            { name: 'งบประมาณใช้ไปแล้ว', data: spentSeries }
        ],
        chart: {
            type: 'bar',
            height: 320,
            fontFamily: varColor('--font-primary'),
            background: 'transparent',
            foreColor: appState.currentTheme === 'dark' ? '#f3f4f6' : '#1f2937',
            toolbar: { show: false }
        },
        plotOptions: {
            bar: {
                horizontal: false,
                columnWidth: '55%',
                borderRadius: 4,
                endingShape: 'rounded'
            }
        },
        dataLabels: {
            enabled: false
        },
        stroke: {
            show: true,
            width: 2,
            colors: ['transparent']
        },
        colors: ['#0ea5e9', '#f59e0b'], // Sky Blue, Amber
        xaxis: {
            categories: categories.length > 0 ? categories : ['ไม่มีข้อมูล'],
            labels: {
                style: {
                    fontSize: '12px',
                    fontFamily: varColor('--font-primary')
                }
            }
        },
        yaxis: {
            title: {
                text: 'งบประมาณ (บาท)',
                style: {
                    fontSize: '12px',
                    fontFamily: varColor('--font-primary'),
                    fontWeight: 500
                }
            },
            labels: {
                formatter: function (val) {
                    return (val / 1000).toLocaleString('th-TH') + 'k';
                },
                style: {
                    fontFamily: 'Inter'
                }
            }
        },
        grid: {
            borderColor: appState.currentTheme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'
        },
        fill: {
            opacity: 1
        },
        legend: {
            position: 'top',
            horizontalAlign: 'right',
            fontFamily: varColor('--font-primary')
        },
        tooltip: {
            y: {
                formatter: function (val) {
                    return "฿" + val.toLocaleString('th-TH') + " บาท";
                }
            }
        },
        theme: {
            mode: appState.currentTheme === 'dark' ? 'dark' : 'light'
        }
    };
    
    const chartDiv = document.getElementById('dept-budget-bar-chart');
    chartDiv.innerHTML = '';
    
    appState.charts.deptBudgetBar = new ApexCharts(chartDiv, options);
    appState.charts.deptBudgetBar.render();
}

// CSS Variable getter utility
function varColor(cssVarName) {
    return getComputedStyle(document.documentElement).getPropertyValue(cssVarName).trim();
}

// ==========================================================================
// SEARCH, FILTERS & TABLE LOGIC
// ==========================================================================
function applyFiltersAndRender() {
    const { search, dept, status } = appState.activeFilters;
    
    appState.filteredProjects = appState.projects.filter(p => {
        const matchesSearch = !search || 
            p.name.toLowerCase().includes(search) || 
            p.responsible.toLowerCase().includes(search) ||
            p.id.toString().includes(search);
            
        const matchesDept = !dept || p.dept === dept;
        const matchesStatus = !status || p.status === status;
        
        return matchesSearch && matchesDept && matchesStatus;
    });
    
    // Sort and render the table
    sortAndRenderTable();
    
    // Recalculate KPIs
    calculateAndRenderKPIs();
    
    // Re-draw charts
    renderCharts();
}

function sortAndRenderTable() {
    const col = appState.sortColumn;
    const dir = appState.sortDirection;
    
    appState.filteredProjects.sort((a, b) => {
        let valA = a[col];
        let valB = b[col];
        
        // Handle sorting for empty strings or nulls
        if (valA === undefined || valA === null) valA = '';
        if (valB === undefined || valB === null) valB = '';
        
        if (typeof valA === 'string') {
            return dir === 'asc' 
                ? valA.localeCompare(valB, 'th') 
                : valB.localeCompare(valA, 'th');
        } else {
            return dir === 'asc' ? valA - valB : valB - valA;
        }
    });
    
    renderTable();
}

function renderTable() {
    const tbody = document.getElementById('table-body');
    const displayedCountSpan = document.getElementById('displayed-count');
    const totalCountSpan = document.getElementById('total-count');
    
    tbody.innerHTML = '';
    
    displayedCountSpan.textContent = appState.filteredProjects.length;
    totalCountSpan.textContent = appState.projects.length;
    
    if (appState.filteredProjects.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="10" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-folder-open fa-2x mb-2 d-block"></i><br>
                    ไม่พบโครงการที่ตรงกับเงื่อนไขการค้นหา
                </td>
            </tr>
        `;
        return;
    }
    
    appState.filteredProjects.forEach(p => {
        const tr = document.createElement('tr');
        
        // Status class mappings
        let statusBadgeClass = 'badge-success';
        if (p.status === 'ยังไม่ดำเนินการ') {
            statusBadgeClass = 'badge-danger';
        } else if (p.status === 'อยู่ระหว่างดำเนินการ') {
            statusBadgeClass = 'badge-warning';
        }
        
        // Progress fill color class mappings
        let progressFillClass = 'fill-success';
        if (p.progress < 30) {
            progressFillClass = 'fill-danger';
        } else if (p.progress < 80) {
            progressFillClass = 'fill-warning';
        }
        
        const formatMoney = (val) => {
            if (val === 0) return '-';
            return val.toLocaleString('th-TH');
        };
        
        tr.innerHTML = `
            <td class="num-font">${p.id}</td>
            <td style="font-weight: 500; max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${p.name}">
                ${p.name}
            </td>
            <td>${p.responsible}</td>
            <td>${p.dept}</td>
            <td class="text-right num-font">${formatMoney(p.budget)}</td>
            <td class="text-right num-font">${formatMoney(p.spent)}</td>
            <td class="text-right num-font">${formatMoney(p.remaining)}</td>
            <td class="text-center">
                <div class="table-progress-container">
                    <div class="table-progress-bar">
                        <div class="table-progress-fill ${progressFillClass}" style="width: ${p.progress}%"></div>
                    </div>
                    <span class="table-progress-percent">${p.progress}%</span>
                </div>
            </td>
            <td class="text-center">
                <span class="badge ${statusBadgeClass}">${p.status}</span>
            </td>
            <td class="text-center">
                <button class="btn-action" data-project-id="${p.id}">
                    <i class="fa-solid fa-magnifying-glass-plus"></i> ดูรายละเอียด
                </button>
            </td>
        `;
        
        // Add click listener for modal
        tr.querySelector('.btn-action').addEventListener('click', () => {
            openProjectModal(p);
        });
        
        tbody.appendChild(tr);
    });
}

function renderErrorState() {
    const tbody = document.getElementById('table-body');
    tbody.innerHTML = `
        <tr>
            <td colspan="10" class="text-center py-5 text-danger" style="font-weight: 500;">
                <i class="fa-solid fa-triangle-exclamation fa-2x mb-3"></i><br>
                ระบบไม่สามารถดาวน์โหลดข้อมูลโครงการจาก Google Sheet ได้ในขณะนี้<br>
                <span class="text-muted" style="font-size: 0.85rem; font-weight: normal; margin-top: 8px; display: inline-block;">
                    กรุณาตรวจสอบว่า Google Sheet ได้เปิดแชร์สาธารณะ (Anyone with the link can view) หรือเช็คการเชื่อมต่ออินเทอร์เน็ตของท่าน
                </span>
            </td>
        </tr>
    `;
}

// ==========================================================================
// MODAL POPUP DETAILS
// ==========================================================================
function openProjectModal(project) {
    const modal = document.getElementById('project-modal');
    const content = document.getElementById('modal-details-content');
    
    // Formatting variables
    const formatMoney = (val) => val.toLocaleString('th-TH') + ' บาท';
    
    let progressFillClass = 'fill-success';
    if (project.progress < 30) {
        progressFillClass = 'fill-danger';
    } else if (project.progress < 80) {
        progressFillClass = 'fill-warning';
    }
    
    let statusBadgeClass = 'badge-success';
    if (project.status === 'ยังไม่ดำเนินการ') {
        statusBadgeClass = 'badge-danger';
    } else if (project.status === 'อยู่ระหว่างดำเนินการ') {
        statusBadgeClass = 'badge-warning';
    }

    content.innerHTML = `
        <div class="modal-grid">
            <div class="modal-field-full">
                <div class="modal-label">ชื่อโครงการ</div>
                <div class="modal-value project-name">${project.name}</div>
            </div>
            
            <div class="modal-divider"></div>
            
            <div>
                <div class="modal-label">รหัสโครงการ</div>
                <div class="modal-value num-font">#${project.id}</div>
            </div>
            <div>
                <div class="modal-label">สถานะปัจจุบัน</div>
                <div class="modal-value">
                    <span class="badge ${statusBadgeClass}" style="padding: 4px 10px; font-size: 0.85rem;">
                        ${project.status}
                    </span>
                </div>
            </div>
            
            <div>
                <div class="modal-label">ผู้รับผิดชอบโครงการ</div>
                <div class="modal-value">${project.responsible}</div>
            </div>
            <div>
                <div class="modal-label">กลุ่มงาน/ฝ่าย</div>
                <div class="modal-value">${project.dept}</div>
            </div>
            
            <div class="modal-divider"></div>
            
            <div>
                <div class="modal-label">งบประมาณที่ได้รับการจัดสรร</div>
                <div class="modal-value num-font text-primary" style="font-size: 1.15rem; font-weight: 700;">
                    ${formatMoney(project.budget)}
                </div>
            </div>
            <div>
                <div class="modal-label">งบประมาณเบิกจ่ายสะสม</div>
                <div class="modal-value num-font text-warning" style="font-size: 1.15rem; font-weight: 700;">
                    ${formatMoney(project.spent)}
                </div>
            </div>
            
            <div>
                <div class="modal-label">งบประมาณคงเหลือสุทธิ</div>
                <div class="modal-value num-font text-success" style="font-size: 1.15rem; font-weight: 700;">
                    ${formatMoney(project.remaining)}
                </div>
            </div>
            <div>
                <div class="modal-label">สัดส่วนการใช้งบประมาณ</div>
                <div class="modal-value num-font">
                    ${project.budget > 0 ? Math.round((project.spent / project.budget) * 100) : 0}% ของงบทั้งหมด
                </div>
            </div>
            
            <div class="modal-divider"></div>
            
            <div class="modal-progress-section">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span class="modal-label" style="margin-bottom: 0; font-weight: 600;">ความก้าวหน้าโครงการ (ความคืบหน้าการทำงาน)</span>
                    <span class="num-font" style="font-weight: 700; font-size: 1.1rem; color: var(--color-primary-light);">${project.progress}%</span>
                </div>
                <div class="table-progress-bar" style="height: 12px;">
                    <div class="table-progress-fill ${progressFillClass}" style="width: ${project.progress}%"></div>
                </div>
            </div>
        </div>
    `;
    
    modal.classList.add('active');
}

function closeModal() {
    document.getElementById('project-modal').classList.remove('active');
}
