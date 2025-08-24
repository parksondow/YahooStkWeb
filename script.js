let stockChart = null;
let volumeChart = null;
let macdChart = null;
let kdChart = null;

document.addEventListener('DOMContentLoaded', function() {
    // 等待 ECharts 載入
    if (typeof echarts === 'undefined') {
        console.error('ECharts 未載入');
        showError('圖表庫載入失敗，請刷新頁面重試');
        return;
    }

    try {
        console.log('開始初始化圖表...');
        initializeCharts();
        setupEventListeners();
        initializeDates();
        console.log('圖表初始化完成');
    } catch (error) {
        console.error('初始化失敗:', error);
        showError('初始化失敗: ' + error.message);
    }
});

function initializeCharts() {
    try {
        // 初始化圖表
        const stockContainer = document.getElementById('stockChart');
        const volumeContainer = document.getElementById('volumeChart');
        const macdContainer = document.getElementById('macdChart');
        const kdContainer = document.getElementById('kdChart');

        if (!stockContainer || !volumeContainer || !macdContainer || !kdContainer) {
            throw new Error('找不到圖表容器');
        }

        stockChart = echarts.init(stockContainer);
        volumeChart = echarts.init(volumeContainer);
        macdChart = echarts.init(macdContainer);
        kdChart = echarts.init(kdContainer);

        // 設置空的初始配置
        const emptyOption = {
            grid: {
                left: '10%',
                right: '10%',
                bottom: '15%'
            },
            xAxis: {
                type: 'category',
                data: [],
                scale: true,
                boundaryGap: false,
                axisLine: { onZero: false },
                splitLine: { show: false }
            },
            yAxis: {
                type: 'value',
                scale: true,
                splitLine: { show: true }
            },
            series: []
        };

        stockChart.setOption(emptyOption);
        volumeChart.setOption(emptyOption);
        macdChart.setOption(emptyOption);
        kdChart.setOption(emptyOption);

        // 添加窗口大小改變的監聽器
        window.addEventListener('resize', function() {
            stockChart.resize();
            volumeChart.resize();
            macdChart.resize();
            kdChart.resize();
        });

    } catch (error) {
        console.error('初始化圖表失敗:', error);
        throw error;
    }
}

function setupEventListeners() {
    const fetchDataBtn = document.getElementById('fetchData');
    const exportCSVBtn = document.getElementById('exportCSV');
    const stockSymbolInput = document.getElementById('stockSymbol');

    fetchDataBtn.addEventListener('click', async () => {
        const symbol = stockSymbolInput.value.trim();
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;

        if (!symbol) {
            showError('請輸入股票代號');
            return;
        }

        if (!startDate || !endDate) {
            showError('請選擇日期範圍');
            return;
        }

        showLoading(true);
        try {
            await fetchData(symbol, startDate, endDate);
            hideError();
        } catch (error) {
            showError('獲取數據失敗: ' + error.message);
        } finally {
            showLoading(false);
        }
    });

    exportCSVBtn.addEventListener('click', downloadCSV);
}

function showError(message) {
    const errorDiv = document.getElementById('error');
    if (errorDiv) {
        errorDiv.textContent = message;
        errorDiv.style.display = 'block';
    }
}

function hideError() {
    const errorDiv = document.getElementById('error');
    if (errorDiv) {
        errorDiv.style.display = 'none';
    }
}

function showLoading(show) {
    const loadingDiv = document.getElementById('loading');
    if (loadingDiv) {
        loadingDiv.style.display = show ? 'block' : 'none';
    }
}

async function fetchData(symbol, startDate, endDate) {
    // 顯示加載動畫並隱藏舊錯誤
    showLoading(true);
    hideError();
    
    try {
        const period1 = Math.floor(new Date(startDate).getTime() / 1000);
        const period2 = Math.floor(new Date(endDate).getTime() / 1000);

        const url = `/api/chart?symbol=${symbol}&period1=${period1}&period2=${period2}`;
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`伺服器錯誤: ${response.statusText} (代碼: ${response.status})`);
        }

        const data = await response.json();

        // 檢查從代理伺服器或Yahoo API返回的頂層錯誤
        if (data.error) {
            throw new Error(data.error);
        }

        // 檢查Yahoo Finance回傳的數據結構是否完整
        if (!data.chart || data.chart.error) {
            const errorMessage = data.chart && data.chart.error ? data.chart.error.description : '無效的股票代碼或查無此區間的資料。';
            throw new Error(errorMessage);
        }

        const stockData = processData(data);
        if (stockData.length === 0) {
            throw new Error('沒有找到有效的股票資料');
        }

        updateCharts(stockData);
        
        // 保存到本地存儲
        localStorage.setItem('lastStockSymbol', symbol);
        document.getElementById('exportCSV').disabled = false;
        
    } catch (error) {
        showError('獲取數據失敗：' + error.message);
    } finally {
        showLoading(false);
    }
}

function processData(data) {
    if (!data || !data.chart || !data.chart.result || !data.chart.result[0]) {
        throw new Error('無效的數據格式');
    }

    const result = data.chart.result[0];
    const quote = result.indicators.quote[0];
    const timestamps = result.timestamp;

    return timestamps.map((time, i) => ({
        time: new Date(time * 1000),
        open: quote.open[i],
        high: quote.high[i],
        low: quote.low[i],
        close: quote.close[i],
        volume: quote.volume[i]
    }));
}

// 計算 MACD 指標
function calculateMACD(data, shortPeriod = 12, longPeriod = 26, signalPeriod = 9) {
    const closes = data.map(item => item.close); // 收盤價
    let shortEMA = 0;
    let longEMA = 0;
    let DIF = [];
    let DEA = [];
    let MACD = [];

    // 計算 DIF
    for (let i = 0; i < closes.length; i++) {
        if (i === 0) {
            shortEMA = closes[i];
            longEMA = closes[i];
            DIF.push(0);
        } else {
            shortEMA = (2 * closes[i] + (shortPeriod - 1) * shortEMA) / (shortPeriod + 1);
            longEMA = (2 * closes[i] + (longPeriod - 1) * longEMA) / (longPeriod + 1);
            DIF.push(shortEMA - longEMA);
        }
    }

    // 計算 DEA 和 MACD
    let signalEMA = DIF[0];
    for (let i = 0; i < DIF.length; i++) {
        if (i === 0) {
            DEA.push(DIF[i]);
            MACD.push(0);
        } else {
            signalEMA = (2 * DIF[i] + (signalPeriod - 1) * signalEMA) / (signalPeriod + 1);
            DEA.push(signalEMA);
            MACD.push((DIF[i] - signalEMA) * 2);
        }
    }

    return { DIF, DEA, MACD };
}

// 計算 KD 指標
function calculateKD(data, period = 9) {
    const highs = data.map(item => item.high);
    const lows = data.map(item => item.low);
    const closes = data.map(item => item.close);
    let K = [];
    let D = [];

    for (let i = 0; i < data.length; i++) {
        if (i < period - 1) {
            K.push(50);
            D.push(50);
            continue;
        }

        const periodHigh = Math.max(...highs.slice(i - period + 1, i + 1));
        const periodLow = Math.min(...lows.slice(i - period + 1, i + 1));
        const RSV = ((closes[i] - periodLow) / (periodHigh - periodLow)) * 100;

        const prevK = K[i - 1] || 50;
        const currentK = (2 * prevK + RSV) / 3;
        K.push(currentK);

        const prevD = D[i - 1] || 50;
        const currentD = (2 * prevD + currentK) / 3;
        D.push(currentD);
    }

    return { K, D };
}

function formatPrice(price) {
    if (price === null || typeof price === 'undefined' || isNaN(price)) {
        return '-';
    }
    const priceNum = Number(price);

    if (priceNum > 10) {
        return priceNum.toFixed(2);
    } else if (priceNum > 0.1) {
        return priceNum.toFixed(4);
    } else {
        return priceNum.toFixed(6);
    }
}

// 更新圖表數據
function updateCharts(data) {
    if (!data || data.length === 0) return;

    const dates = data.map(item => formatDate(item.time));
    const volumes = data.map(item => item.volume);
    
    // 計算技術指標
    const macdData = calculateMACD(data);
    const kdData = calculateKD(data);

    // 更新 K 線圖
    stockChart.setOption({
        tooltip: {
            trigger: 'axis',
            axisPointer: {
                type: 'cross'
            },
            formatter: function (params) {
                // ECharts 的 params 結構有時不一致，做個保護
                if (!params || params.length === 0) return '';

                const kline = params.find(p => p.seriesType === 'candlestick');
                let res = `${params[0].axisValue}<br/>`;

                if(kline) {
                    res += `開盤: <strong>${formatPrice(kline.data[1])}</strong><br/>`;
                    res += `收盤: <strong>${formatPrice(kline.data[2])}</strong><br/>`;
                    res += `最低: <strong>${formatPrice(kline.data[3])}</strong><br/>`;
                    res += `最高: <strong>${formatPrice(kline.data[4])}</strong><br/>`;
                }

                params.forEach(p => {
                    if (p.seriesType === 'line') {
                        res += `${p.marker} ${p.seriesName}: <strong>${formatPrice(p.value)}</strong><br/>`;
                    }
                });
                return res;
            }
        },
        legend: {
            data: ['K線', 'MA5', 'MA20']
        },
        grid: {
            left: '10%',
            right: '10%'
        },
        xAxis: {
            type: 'category',
            data: dates,
            scale: true,
            boundaryGap: false,
        },
        yAxis: {
            scale: true,
            splitArea: {
                show: true
            }
        },
        dataZoom: [
            {
                type: 'inside',
                xAxisIndex: [0],
                start: 0,
                end: 100
            },
            {
                show: true,
                type: 'slider',
                xAxisIndex: [0],
                bottom: 10,
                start: 0,
                end: 100
            }
        ],
        series: [
            {
                name: 'K線',
                type: 'candlestick',
                data: data.map(item => [item.open, item.close, item.low, item.high]),
                itemStyle: {
                    color: '#ffffff',      // 陽線填充色（白色）
                    color0: '#000000',     // 陰線填充色（黑色）
                    borderColor: '#000000', // 陽線邊框色（黑色）
                    borderColor0: '#000000' // 陰線邊框色（黑色）
                }
            },
            {
                name: 'MA5',
                type: 'line',
                data: calculateMA(5, data),
                smooth: false,             // 關閉平滑
                symbol: 'none',            // 移除數據點
                lineStyle: {
                    width: 1               // 細線
                }
            },
            {
                name: 'MA20',
                type: 'line',
                data: calculateMA(20, data),
                smooth: false,             // 關閉平滑
                symbol: 'none',            // 移除數據點
                lineStyle: {
                    width: 1               // 細線
                }
            }
        ]
    });

    // 更新成交量圖
    volumeChart.setOption({
        dataZoom: [
            {
                type: 'inside',
                xAxisIndex: [0],
                start: 0,
                end: 100
            },
            {
                show: true,
                type: 'slider',
                xAxisIndex: [0],
                bottom: 10,
                start: 0,
                end: 100
            }
        ],
        xAxis: {
            data: dates,
            scale: true,
            boundaryGap: false
        },
        series: [{
            type: 'bar',
            data: volumes,
            itemStyle: {
                color: function(params) {
                    const item = data[params.dataIndex];
                    return item.close >= item.open ? '#ef232a' : '#14b143';
                }
            }
        }]
    });

    // 更新 MACD 圖
    macdChart.setOption({
        tooltip: {
            trigger: 'axis',
            axisPointer: {
                type: 'cross'
            },
            formatter: function (params) {
                if (!params || params.length === 0) return '';
                let res = `${params[0].axisValue}<br/>`;
                params.forEach(p => {
                    res += `${p.marker} ${p.seriesName}: <strong>${formatPrice(p.value)}</strong><br/>`;
                });
                return res;
            }
        },
        legend: {
            data: ['DIF', 'DEA', 'MACD']
        },
        grid: {
            left: '10%',
            right: '10%'
        },
        xAxis: {
            type: 'category',
            data: dates,
            scale: true,
            boundaryGap: false
        },
        yAxis: {
            scale: true,
            splitArea: {
                show: true
            }
        },
        dataZoom: [
            {
                type: 'inside',
                xAxisIndex: [0],
                start: 0,
                end: 100
            },
            {
                show: true,
                type: 'slider',
                xAxisIndex: [0],
                bottom: 10,
                start: 0,
                end: 100
            }
        ],
        series: [{
            name: 'DIF',
            type: 'line',
            data: macdData.DIF,
            symbol: 'none',
            lineStyle: {
                width: 1.5,
                color: '#d20000'  // 深紅色
            }
        }, { 
            name: 'DEA',
            type: 'line',
            data: macdData.DEA,
            symbol: 'none',
            lineStyle: {
                width: 1.5,
                color: '#007500'  // 深綠色
            }
        }, { 
            name: 'MACD',
            type: 'bar',
            data: macdData.MACD,
            itemStyle: {
                color: function(params) {
                    return params.data >= 0 ? '#d20000' : '#007500';
                }
            }
        }]
    });

    // 更新 KD 圖
    kdChart.setOption({
        tooltip: {
            trigger: 'axis',
            axisPointer: {
                type: 'cross'
            },
            formatter: function (params) {
                if (!params || params.length === 0) return '';
                let res = `${params[0].axisValue}<br/>`;
                params.forEach(p => {
                    res += `${p.marker} ${p.seriesName}: <strong>${formatPrice(p.value)}</strong><br/>`;
                });
                return res;
            }
        },
        legend: {
            data: ['K', 'D']
        },
        grid: {
            left: '10%',
            right: '10%'
        },
        xAxis: {
            type: 'category',
            data: dates,
            scale: true,
            boundaryGap: false
        },
        yAxis: {
            scale: true,
            min: 0,
            max: 100,
            splitArea: {
                show: true
            }
        },
        dataZoom: [
            {
                type: 'inside',
                xAxisIndex: [0],
                start: 0,
                end: 100
            },
            {
                show: true,
                type: 'slider',
                xAxisIndex: [0],
                bottom: 10,
                start: 0,
                end: 100
            }
        ],
        series: [{
            name: 'K',
            type: 'line',
            data: kdData.K,
            symbol: 'none',
            lineStyle: {
                width: 1.5,
                color: '#d20000'  // 深紅色
            }
        }, { 
            name: 'D',
            type: 'line',
            data: kdData.D,
            symbol: 'none',
            lineStyle: {
                width: 1.5,
                color: '#007500'  // 深綠色
            }
        }]
    });

    // 連接所有圖表，使它們同步縮放
    echarts.connect([stockChart, volumeChart, macdChart, kdChart]);

    // 更新表格
    updatePriceTable(data);
}

// 更新價格表格
function updatePriceTable(data) {
    const tbody = document.querySelector('#priceTable tbody');
    tbody.innerHTML = '';
    
    // 顯示所有數據，按日期從舊到新排序
    const sortedData = [...data].sort((a, b) => new Date(a.time) - new Date(b.time));
    
    sortedData.forEach(item => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${formatDate(item.time)}</td>
            <td>${formatPrice(item.open)}</td>
            <td>${formatPrice(item.high)}</td>
            <td>${formatPrice(item.low)}</td>
            <td>${formatPrice(item.close)}</td>
            <td>${item.volume.toLocaleString()}</td>
        `;
        tbody.appendChild(row);
    });
}

function formatDate(date) {
    const mm = date.getMonth() + 1;
    const dd = date.getDate();
    return [date.getFullYear(),
            (mm > 9 ? '' : '0') + mm,
            (dd > 9 ? '' : '0') + dd
           ].join('-');
}

function downloadCSV() {
    const symbol = document.getElementById('stockSymbol').value;
    const rows = [
        ['日期', '開盤', '最高', '最低', '收盤', '成交量']
    ];
    
    // 獲取圖表數據
    const option = stockChart.getOption();
    const dates = option.xAxis[0].data;
    const kData = option.series[0].data;
    const volumes = volumeChart.getOption().series[0].data;
    
    // 組織數據
    for (let i = 0; i < dates.length; i++) {
        rows.push([
            dates[i],
            kData[i][0],  // 開盤
            kData[i][3],  // 最高
            kData[i][2],  // 最低
            kData[i][1],  // 收盤
            volumes[i]    // 成交量
        ]);
    }
    
    // 生成 CSV 內容
    const csvContent = rows.map(row => row.join(',')).join('\n');
    
    // 創建下載連結
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${symbol}_stock_data.csv`;
    link.click();
}

function calculateMA(dayCount, data) {
    const result = [];
    for (let i = 0; i < data.length; i++) {
        if (i < dayCount) {
            result.push('-');
            continue;
        }
        let sum = 0;
        for (let j = 0; j < dayCount; j++) {
            sum += data[i - j].close;
        }
        result.push(sum / dayCount);
    }
    return result;
}

function initializeDates() {
    const today = new Date();
    const endDateInput = document.getElementById('endDate');
    const startDateInput = document.getElementById('startDate');

    // 設置結束日期為今天
    const endDateStr = formatDate(today);
    endDateInput.value = endDateStr;
    
    // 設置開始日期為今年的1月1日
    const startDate = new Date(today.getFullYear(), 0, 1);
    const startDateStr = formatDate(startDate);
    startDateInput.value = startDateStr;

    // 設置日期輸入框的最大值為今天
    endDateInput.max = endDateStr;
    startDateInput.max = endDateStr;
}


// 監聽鍵盤事件，按下 Enter 鍵時觸發查詢
document.getElementById('stockSymbol').addEventListener('keyup', function(event) {
    if (event.key === 'Enter') {
        document.getElementById('fetchData').click();
    }
});
