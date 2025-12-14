document.addEventListener('DOMContentLoaded', () => {
    const assetsList = document.getElementById('assets-list');
    const addAssetBtn = document.getElementById('add-asset-btn');
    const analyzeBtn = document.getElementById('analyze-btn');
    const optimizeBtn = document.getElementById('optimize-btn');
    const resultsArea = document.getElementById('results-area');
    const loader = document.getElementById('loading-overlay');
    const optimizationResults = document.getElementById('optimization-results');
    const marketUsBtn = document.getElementById('market-us');
    const marketBrBtn = document.getElementById('market-br');
    const comparisonChartSection = document.getElementById('comparison-chart-section');

    // State
    let currentTickers = [];
    let currentResults = null;
    let animationTimeout = null;
    let chartInstance = null;
    let isBrMarket = false; // Default US

    // Market Button Listeners
    function updateMarketState(isBr) {
        isBrMarket = isBr;
        if (isBr) {
            marketBrBtn.dataset.active = "true";
            marketUsBtn.dataset.active = "false";
        } else {
            marketBrBtn.dataset.active = "false";
            marketUsBtn.dataset.active = "true";
        }
    }

    marketUsBtn.addEventListener('click', () => updateMarketState(false));
    marketBrBtn.addEventListener('click', () => updateMarketState(true));

    // Helper to create rows
    function createAssetRow(ticker = '', weight = '') {
        const div = document.createElement('div');
        div.className = 'flex gap-4 items-center'; // input-row replacement
        div.innerHTML = `
            <div class="flex-1">
                <input type="text" placeholder="Ticker (ex: AAPL/VALE3.SA)" class="ticker-input w-full bg-bg border border-border text-text p-3 rounded-lg focus:outline-none focus:border-primary transition-colors duration-200" value="${ticker}">
            </div>
            <div class="flex-1">
                <input type="number" placeholder="Peso (0-1)" class="weight-input w-full bg-bg border border-border text-text p-3 rounded-lg focus:outline-none focus:border-primary transition-colors duration-200" step="0.01" min="0" max="1" value="${weight}">
            </div>
            <button class="remove-btn text-red-500 hover:text-red-400 text-2xl px-2 transition-colors" onclick="this.parentElement.remove()">×</button>
        `;
        assetsList.appendChild(div);
    }

    // Initial rows
    createAssetRow('AAPL', '0.5');
    createAssetRow('MSFT', '0.5');

    addAssetBtn.addEventListener('click', () => {
        createAssetRow();
    });

    // Check for file protocol
    if (window.location.protocol === 'file:') {
        alert("Você está abrindo este arquivo diretamente. Por favor execute 'python app.py' no terminal e acesse http://127.0.0.1:5000 no navegador.");
        return;
    }

    // Analyze Click
    analyzeBtn.addEventListener('click', async () => {
        const rows = document.querySelectorAll('#assets-list > div');
        const tickers = [];
        const weights = [];
        let totalWeight = 0;
        // Check for file protocol
        if (isBrMarket) {
            // Logic handled in updateMarketState / analyze
        }

        rows.forEach(row => {
            let t = row.querySelector('.ticker-input').value.trim().toUpperCase();
            const w = parseFloat(row.querySelector('.weight-input').value);

            // Auto append .SA if BR Market and not present
            if (isBrMarket && t && !t.endsWith('.SA')) {
                t += '.SA';
                row.querySelector('.ticker-input').value = t; // Update input for user visibility
            }

            if (t && !isNaN(w)) {
                tickers.push(t);
                weights.push(w);
                totalWeight += w;
            }
        });

        if (tickers.length < 2) {
            alert("Por favor insira pelo menos 2 ativos.");
            return;
        }

        if (Math.abs(totalWeight - 1.0) > 0.05) {
            alert(`O peso total é ${totalWeight.toFixed(2)}. Deveria ser próximo de 1.0`);
        }

        showLoading(true);

        // Clear any existing timeout
        if (animationTimeout) clearTimeout(animationTimeout);

        // Hide results with fade
        resultsArea.classList.add('opacity-0');

        // Set timeout to hide element after fade, but check before applying
        animationTimeout = setTimeout(() => {
            if (resultsArea.classList.contains('opacity-0')) {
                resultsArea.classList.add('hidden');
                optimizationResults.classList.add('hidden');
                comparisonChartSection.classList.add('hidden');
            }
        }, 500);

        optimizeBtn.disabled = true;

        try {
            const riskFreeRate = isBrMarket ? 0.1500 : 0.375; // USA 3.75%, BR 15.00% att manual
            const targetUrl = '/api/analyze';
            const response = await fetch(targetUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tickers, weights, risk_free_rate: riskFreeRate })
            });

            if (!response.ok) {
                const err = await response.json();
                throw new Error(err.error || 'Failed to analyze');
            }

            const data = await response.json();
            currentResults = data;
            currentTickers = tickers;

            displayMetrics(data);
            displayCorrelation(data.correlation_matrix, data.tickers);

            // Render Chart (initially just user portfolio)
            renderComparisonChart(data.dates, data.cumulative_returns, null);
            comparisonChartSection.classList.remove('hidden');

            // Cancel any pending hide
            if (animationTimeout) clearTimeout(animationTimeout);

            // Show results
            resultsArea.classList.remove('hidden');
            // Small delay to allow display flex to apply before changing opacity
            requestAnimationFrame(() => {
                resultsArea.classList.remove('opacity-0');
            });

            optimizeBtn.disabled = false;

        } catch (error) {
            console.error(error);
            if (error.message.includes('Failed to fetch')) {
                alert("Erro de Rede: Falha ao contatar o servidor. Certifique-se que 'python app.py' está rodando e acesse via http://127.0.0.1:5000");
            } else {
                alert(error.message);
            }
        } finally {
            showLoading(false);
        }
    });

    // Optimize Click
    optimizeBtn.addEventListener('click', async () => {
        if (!currentTickers.length) return;

        showLoading(true);
        try {
            // isBrMarket already set globally
            const riskFreeRate = isBrMarket ? 0.15 : 0.0375;
            const response = await fetch('/api/optimize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tickers: currentTickers, risk_free_rate: riskFreeRate })
            });

            if (!response.ok) throw new Error('Falha na otimização');

            const data = await response.json();
            console.log('Optimization Data:', data); // Debug log
            renderOptimizationTable(data);

            // Update Chart with Optimized Line
            if (currentResults && currentResults.dates) {
                renderComparisonChart(currentResults.dates, currentResults.cumulative_returns, data.cumulative_returns);
            }

            optimizationResults.classList.remove('hidden');
        } catch (error) {
            console.error(error);
            if (error.message.includes('Failed to fetch')) {
                alert("Erro de Rede: Falha ao contatar o servidor. Certifique-se que 'python app.py' está rodando e acesse via http://127.0.0.1:5000");
            } else {
                alert(error.message);
            }
        } finally {
            showLoading(false);
        }
    });

    function displayMetrics(data) {
        document.getElementById('metric-return').innerText = (data.annualized_return * 100).toFixed(2) + '%';
        document.getElementById('metric-volatility').innerText = (data.annualized_volatility * 100).toFixed(2) + '%';
        document.getElementById('metric-sharpe').innerText = data.sharpe_ratio.toFixed(2);

        // Grade Display
        const gradeEl = document.getElementById('correlation-grade');
        if (data.correlation_grade) {
            gradeEl.innerText = data.correlation_grade;
            gradeEl.classList.remove('hidden', 'text-red-400', 'text-orange-400', 'text-green-400', 'text-blue-400', 'bg-red-400/10', 'bg-orange-400/10', 'bg-green-400/10', 'bg-blue-400/10');

            let colorClass = 'text-blue-400 bg-blue-400/10';
            if (data.correlation_grade_color === 'red') colorClass = 'text-red-400 bg-red-400/10';
            if (data.correlation_grade_color === 'orange') colorClass = 'text-orange-400 bg-orange-400/10';
            if (data.correlation_grade_color === 'green') colorClass = 'text-green-400 bg-green-400/10';

            // Manually adding classes string
            const classes = colorClass.split(' ');
            gradeEl.classList.add(...classes);
            gradeEl.classList.remove('hidden');
        } else {
            gradeEl.classList.add('hidden');
        }
    }

    function displayCorrelation(matrix, tickers) {
        const table = document.getElementById('correlation-table');
        table.innerHTML = '';

        // Header Row
        const thead = document.createElement('thead');
        const headerRow = document.createElement('tr');

        // Corner cell
        const cornerTh = document.createElement('th');
        cornerTh.className = 'p-3 border text-text-secondary border-border bg-card/50';
        headerRow.appendChild(cornerTh);

        tickers.forEach(t => {
            const th = document.createElement('th');
            th.innerText = t;
            th.className = 'p-3 border text-text-secondary border-border bg-card/50 font-semibold';
            headerRow.appendChild(th);
        });
        thead.appendChild(headerRow);
        table.appendChild(thead);

        // Body
        const tbody = document.createElement('tbody');
        tickers.forEach(t1 => {
            const tr = document.createElement('tr');
            // Row Header
            const th = document.createElement('th');
            th.innerText = t1;
            th.className = 'p-3 border text-text-secondary border-border bg-card/50 font-semibold';
            tr.appendChild(th);

            tickers.forEach(t2 => {
                const td = document.createElement('td');
                const val = matrix[t1][t2];
                td.innerText = val.toFixed(2);
                td.className = 'p-3 border border-border text-center transition-colors hover:bg-white/5';

                // Color coding
                if (t1 === t2) {
                    td.classList.add('bg-border', 'text-text-secondary');
                } else {
                    const opacity = Math.abs(val);
                    if (val > 0.5) {
                        // Red-ish for high correlation
                        td.style.color = `rgba(248, 81, 73, ${opacity})`;
                    } else {
                        // Blue-ish for low correlation (diversification)
                        td.style.color = `rgba(59, 130, 246, ${opacity + 0.3})`;
                    }
                }
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
    }

    function renderOptimizationTable(data) {
        const tbody = document.querySelector('#optimization-table tbody');
        tbody.innerHTML = '';

        // Update Metrics
        if (data.optimized_return !== undefined) {
            document.getElementById('opt-return').innerText = (data.optimized_return * 100).toFixed(2) + '%';
            document.getElementById('opt-volatility').innerText = (data.optimized_volatility * 100).toFixed(2) + '%';
            document.getElementById('opt-sharpe').innerText = data.optimized_sharpe.toFixed(2);
        }

        const weights = data.optimized_weights;
        console.log('Rendering weights:', weights);

        const currentData = {};
        document.querySelectorAll('#assets-list > div').forEach(row => {
            const t = row.querySelector('.ticker-input').value.trim().toUpperCase();
            const w = parseFloat(row.querySelector('.weight-input').value);
            if (t) currentData[t] = w;
        });


        for (const [ticker, optWeight] of Object.entries(weights)) {
            const tr = document.createElement('tr');
            tr.className = 'hover:bg-white/5 transition-colors border-b border-border last:border-0';

            const currWeight = currentData[ticker] || 0;
            const change = optWeight - currWeight;

            // Updated classes to Tailwind
            let changeClass = 'text-text-secondary';
            let changeText = '0%';

            if (Math.abs(change) > 0.001) {
                changeClass = change > 0 ? 'text-green-400 font-semibold' : 'text-red-400 font-semibold';
                changeText = (change * 100).toFixed(1) + '%';
                if (change > 0) changeText = '+' + changeText;
            }

            tr.innerHTML = `
                <td class="p-3 font-semibold">${ticker}</td>
                <td class="p-3">${(currWeight * 100).toFixed(1)}%</td>
                <td class="p-3">${(optWeight * 100).toFixed(1)}%</td>
                <td class="p-3 ${changeClass}">${changeText}</td>
            `;
            tbody.appendChild(tr);
        }
    }

    function renderComparisonChart(dates, userReturns, optimizedReturns) {
        const ctx = document.getElementById('comparisonChart').getContext('2d');

        if (chartInstance) {
            chartInstance.destroy();
        }

        const datasets = [
            {
                label: 'Seu Portfólio',
                data: userReturns.map(v => v * 100), // convert to %
                borderColor: '#238636', // Primary Color
                backgroundColor: 'rgba(35, 134, 54, 0.1)',
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                tension: 0.1
            }
        ];

        if (optimizedReturns) {
            datasets.push({
                label: 'Portfólio Otimizado (Max Sharpe)',
                data: optimizedReturns.map(v => v * 100),
                borderColor: '#1f6feb', // Accent Color
                backgroundColor: 'rgba(31, 111, 235, 0.1)',
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                tension: 0.1
            });
        }

        chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: dates,
                datasets: datasets
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false,
                },
                plugins: {
                    legend: {
                        labels: {
                            color: '#f0f6fc'
                        }
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                        callbacks: {
                            label: function (context) {
                                return context.dataset.label + ': ' + context.parsed.y.toFixed(2) + '%';
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: {
                            color: '#30363d'
                        },
                        ticks: {
                            color: '#8b949e',
                            maxTicksLimit: 10
                        }
                    },
                    y: {
                        grid: {
                            color: '#30363d'
                        },
                        ticks: {
                            color: '#8b949e',
                            callback: function (value) {
                                return value + '%';
                            }
                        }
                    }
                }
            }
        });
    }

    function showLoading(show) {
        if (show) loader.classList.remove('hidden');
        else loader.classList.add('hidden');
    }
});
