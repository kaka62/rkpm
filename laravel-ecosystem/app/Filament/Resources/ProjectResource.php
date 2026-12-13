<?php

declare(strict_types=1);

namespace App\Filament\Resources;

use App\Models\Project;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Resources\Resource;
use Filament\Tables;
use Filament\Tables\Table;

final class ProjectResource extends Resource
{
    protected static ?string $model = Project::class;
    protected static ?string $navigationIcon = 'heroicon-o-building-office-2';
    protected static ?string $tenantOwnershipRelationshipName = 'tenant';

    public static function form(Form $form): Form
    {
        return $form->schema([
            Forms\Components\TextInput::make('code')->required()->maxLength(32),
            Forms\Components\TextInput::make('name')->required()->maxLength(160),
            Forms\Components\TextInput::make('client_name')->required()->maxLength(160),
            Forms\Components\Select::make('status')->options([
                'tendering' => 'Tendering',
                'active' => 'Active Execution',
                'handover' => 'Handover',
                'closed' => 'Closed',
            ])->required(),
            Forms\Components\TextInput::make('overhead_margin_pct')->numeric()->default(12.50)->suffix('%'),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table->columns([
            Tables\Columns\TextColumn::make('code')->searchable()->sortable(),
            Tables\Columns\TextColumn::make('name')->searchable(),
            Tables\Columns\TextColumn::make('client_name'),
            Tables\Columns\TextColumn::make('status')->badge(),
            Tables\Columns\TextColumn::make('contract_value')->money('USD')->sortable(),
        ]);
    }
}
